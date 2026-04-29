// AssignFlow - main script
// made this for my web dev project lol
// handles login for student, faculty and admin
// admin can do everything, faculty can do most things, students get basic stuff only
 
'use strict';
 
// simple helpers to avoid null DOM crashes across multi-page setup
const $id = (id) => document.getElementById(id);
const on = (el, ev, fn) => { if (el) el.addEventListener(ev, fn); };
const getPageType = () => document.documentElement.dataset.page || 'login';
const roleToPage = (role) => (role === 'admin' ? 'admin.html' : role === 'faculty' ? 'faculty.html' : 'student.html');
function redirectTo(url) { window.location.href = url; }

// Hardcoded users - only admin is pre-defined; students & faculty must sign up
const KNOWN_USERS = [
  // Admin user object is used only after admin auth succeeds
  { id: 'a1', role: 'admin',  name: 'System Admin', avatar: 'SA', dept: 'Administration' },
];

// Admin credentials (unique, only admin should know)
const ADMIN_LOGIN_ID = 'ADMIN001';
const ADMIN_PASSWORD = 'admin123';

// soft-delete support (so admin can "delete" even demo users)
function loadDeletedKnownUserIds() {
  try {
    const raw = localStorage.getItem('af_deleted_known_users');
    const ids = raw ? JSON.parse(raw) : [];
    return Array.isArray(ids) ? ids : [];
  } catch { return []; }
}
function saveDeletedKnownUserIds(ids) {
  localStorage.setItem('af_deleted_known_users', JSON.stringify(ids));
}

function loadPermaDeletedKnownUserIds() {
  try {
    const raw = localStorage.getItem('af_perma_deleted_known_users');
    const ids = raw ? JSON.parse(raw) : [];
    return Array.isArray(ids) ? ids : [];
  } catch { return []; }
}
function savePermaDeletedKnownUserIds(ids) {
  localStorage.setItem('af_perma_deleted_known_users', JSON.stringify(ids));
}

function loadDeletedUsersBin() {
  try {
    const raw = localStorage.getItem('af_deleted_users_bin');
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch { return []; }
}
function saveDeletedUsersBin(list) {
  localStorage.setItem('af_deleted_users_bin', JSON.stringify(list));
}

function loadRegisteredUsers() {
  try {
    const raw = localStorage.getItem('af_users');
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}
function saveRegisteredUsers(users) {
  localStorage.setItem('af_users', JSON.stringify(users));
}

function getKnownUsersActive() {
  const deleted = new Set(loadDeletedKnownUserIds());
  const perma = new Set(loadPermaDeletedKnownUserIds());
  return KNOWN_USERS.filter(u => !deleted.has(u.id) && !perma.has(u.id));
}
function getAllUsersActive() {
  // registered users are always mutable; known users can be soft-deleted via list above
  return [...getKnownUsersActive(), ...loadRegisteredUsers()];
}
function findUserById(id) {
  return getAllUsersActive().find(u => u.id === id) || null;
}
function isKnownUserId(id) {
  return KNOWN_USERS.some(u => u.id === id);
}
function deleteUserById(userId) {
  // protect admin account
  const known = KNOWN_USERS.find(u => u.id === userId);
  if (known?.role === 'admin') return false;

  // remove from registered if present
  const reg = loadRegisteredUsers();
  const regIdx = reg.findIndex(u => u.id === userId);
  if (regIdx !== -1) {
    const bin = loadDeletedUsersBin();
    bin.unshift({ deletedAt: new Date().toISOString(), user: reg[regIdx] });
    if (bin.length > 50) bin.length = 50;
    saveDeletedUsersBin(bin);
    reg.splice(regIdx, 1);
    saveRegisteredUsers(reg);
  } else if (isKnownUserId(userId)) {
    // soft delete known user
    const ids = loadDeletedKnownUserIds();
    if (!ids.includes(userId)) {
      ids.push(userId);
      saveDeletedKnownUserIds(ids);
    }
  } else {
    return false;
  }

  // remove their data
  app.assignments = app.assignments.filter(a => a.ownerId !== userId);
  app.feedback = app.feedback.filter(f => f.facultyId !== userId);
  persist();
  return true;
}

function permanentlyDeleteUser(userId) {
  const known = KNOWN_USERS.find(u => u.id === userId);
  if (known?.role === 'admin') return false;

  // If it's a registered user in bin: remove from bin (cannot restore)
  const bin = loadDeletedUsersBin();
  const idx = bin.findIndex(x => x?.user?.id === userId);
  if (idx !== -1) {
    bin.splice(idx, 1);
    saveDeletedUsersBin(bin);
    return true;
  }

  // If it's a known user: lock it as permanently deleted (cannot restore)
  if (isKnownUserId(userId)) {
    const deleted = loadDeletedKnownUserIds();
    if (!deleted.includes(userId)) {
      deleted.push(userId);
      saveDeletedKnownUserIds(deleted);
    }
    const perma = loadPermaDeletedKnownUserIds();
    if (!perma.includes(userId)) {
      perma.push(userId);
      savePermaDeletedKnownUserIds(perma);
    }
    return true;
  }

  return false;
}

function restoreUserById(userId) {
  // restore known users
  if (isKnownUserId(userId)) {
    const perma = new Set(loadPermaDeletedKnownUserIds());
    if (perma.has(userId)) return false;
    const ids = loadDeletedKnownUserIds();
    saveDeletedKnownUserIds(ids.filter(id => id !== userId));
    return true;
  }

  // restore registered users from bin
  const bin = loadDeletedUsersBin();
  const idx = bin.findIndex(x => x?.user?.id === userId);
  if (idx === -1) return false;
  const entry = bin[idx];
  const user = entry.user;

  const reg = loadRegisteredUsers();
  if (!reg.some(u => u.id === userId)) {
    reg.push(user);
    saveRegisteredUsers(reg);
  }
  bin.splice(idx, 1);
  saveDeletedUsersBin(bin);
  return true;
}
 
// current app state
let app = {
  currentUser: null,
  currentPage: null,
  assignments: [],
  subjects: [],
  activities: [],
  feedback: [],
  calYear: new Date().getFullYear(),
  calMonth: new Date().getMonth(),
  calSelDate: null,
  filterTab: 'all',
  sortMode: 'deadline-asc',
  editingAssignId: null,
  feedbackTargetId: null,
  newSelectedPriority: 'medium',
  newSelectedColor: '#7C6EFA',
};
 
// save to localstorage
function persist() {
  localStorage.setItem('af_data', JSON.stringify({
    assignments: app.assignments,
    subjects: app.subjects,
    activities: app.activities,
    feedback: app.feedback,
  }));
}
 
// load from localstorage
function hydrate() {
  try {
    const raw = localStorage.getItem('af_data');
    if (raw) {
      const d = JSON.parse(raw);
      app.assignments = d.assignments || [];
      app.subjects    = d.subjects    || [];
      app.activities  = d.activities  || [];
      app.feedback    = d.feedback    || [];
    }
  } catch(e) { /* silent fail */ }
}
 
// little helper functions
function uid() { return Math.random().toString(36).slice(2, 9) + Date.now().toString(36); }
 
function esc(s) {
  return (s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}
 
function fmtDate(ds) {
  if (!ds) return '—';
  const d = new Date(ds + 'T00:00:00');
  return d.toLocaleDateString('en-IN', { day:'numeric', month:'short', year:'numeric' });
}
 
function daysLeft(ds) {
  if (!ds) return null;
  const t = new Date(); t.setHours(0,0,0,0);
  const d = new Date(ds + 'T00:00:00');
  return Math.ceil((d - t) / 86400000);
}
 
function isOverdue(a) {
  if (a.status === 'completed') return false;
  const d = daysLeft(a.dueDate);
  return d !== null && d < 0;
}
 
function initials(name) {
  return name.split(' ').map(w=>w[0]).join('').slice(0,2).toUpperCase();
}
 
function getSubject(id) { return app.subjects.find(s=>s.id===id)||null; }
function getFeedback(assignId) { return app.feedback.filter(f => f.assignmentId === assignId); }
 
function addActivity(text) {
  app.activities.unshift({ text, time: new Date().toISOString() });
  if (app.activities.length > 30) app.activities.pop();
}
 
function toast(msg, type='info') {
  const wrap = $id('toastWrap');
  if (!wrap) return;
  const el = document.createElement('div');
  el.className = `toast t-${type}`;
  el.innerHTML = `<span class="toast-dot"></span><span>${msg}</span>`;
  wrap.appendChild(el);
  setTimeout(() => {
    el.classList.add('out');
    setTimeout(() => el.remove(), 250);
  }, 2700);
}
 
// theme stuff
function setTheme(t) {
  document.documentElement.setAttribute('data-theme', t);
  localStorage.setItem('af_theme', t);
}
function currentTheme() { return document.documentElement.getAttribute('data-theme') || 'dark'; }
 
on($id('themeToggleLogin'), 'click', () => setTheme(currentTheme() === 'dark' ? 'light' : 'dark'));
on($id('themeToggleApp'), 'click', () => setTheme(currentTheme() === 'dark' ? 'light' : 'dark'));
 
// =================================
// LOGIN
// student & faculty must SIGN UP first, then LOG IN using their IDs
// admin has a fixed unique ID + password (no signup)
// =================================
 
let loginRole = 'student';
let authMode = 'signup'; // 'signup' | 'login'

function setAuthMode(mode) {
  authMode = mode;
  const suTab = document.getElementById('authTabSignup');
  const liTab = document.getElementById('authTabLogin');
  if (suTab) suTab.classList.toggle('active', mode === 'signup');
  if (liTab) liTab.classList.toggle('active', mode === 'login');

  const suWrap = document.getElementById('signupWrap');
  const liWrap = document.getElementById('loginWrap');
  if (suWrap) suWrap.style.display = mode === 'signup' ? 'block' : 'none';
  if (liWrap) liWrap.style.display = mode === 'login' ? 'block' : 'none';

  // admin uses separate modal (no role button)
}

function resolveKnownUserByLoginId(role, loginId) {
  const known = getKnownUsersActive();
  if (role === 'student') return known.find(u => u.role === 'student' && u.rollNo === loginId) || null;
  if (role === 'faculty') return known.find(u => u.role === 'faculty' && u.facultyId === loginId) || null;
  if (role === 'admin')   return known.find(u => u.role === 'admin') || null;
  return null;
}

function resolveRegisteredUserByLoginId(role, loginId) {
  const users = loadRegisteredUsers();
  return users.find(u => u.role === role && u.loginId === loginId) || null;
}
 
document.querySelectorAll('.role-btn[data-role]').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.role-btn[data-role]').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    loginRole = btn.dataset.role;
 
    const hints = {
      student: authMode === 'signup' ? 'Create your Student ID + password first' : 'Log in with your Student ID + password',
      faculty: authMode === 'signup' ? 'Create your Faculty ID + password first' : 'Log in with your Faculty ID + password',
      admin:   'Admin login requires unique Admin ID + password',
    };
    const hint = $id('demoHintText');
    if (hint) hint.textContent = hints[loginRole];
  });
});
 
on($id('togglePw'), 'click', () => {
  const inp = $id('loginPassword');
  if (!inp) return;
  inp.type = inp.type === 'password' ? 'text' : 'password';
});
 
on($id('loginBtn'), 'click', doLogin);
on($id('loginPassword'), 'keydown', e => { if (e.key === 'Enter') doLogin(); });

on($id('signupBtn'), 'click', doSignup);
on($id('signupPassword'), 'keydown', e => { if (e.key === 'Enter') doSignup(); });

on($id('authTabSignup'), 'click', () => setAuthMode('signup'));
on($id('authTabLogin'), 'click', () => setAuthMode('login'));
on($id('adminLoginBtn'), 'click', doAdminLogin);
on($id('adminLoginPassword'), 'keydown', e => { if (e.key === 'Enter') doAdminLogin(); });

function doAdminLogin() {
  const idInp = $id('adminLoginId');
  const pwInp = $id('adminLoginPassword');
  const idErr = $id('adminIdError');
  const pwErr = $id('adminPwError');
  if (!idInp || !pwInp || !idErr || !pwErr) return;

  idErr.textContent = '';
  pwErr.textContent = '';

  const id = idInp.value.trim().toUpperCase();
  const pw = pwInp.value;
  if (!id) { idErr.textContent = 'Please enter Admin ID'; return; }
  if (!pw) { pwErr.textContent = 'Please enter password'; return; }
  if (id !== ADMIN_LOGIN_ID || pw !== ADMIN_PASSWORD) {
    idErr.textContent = 'Invalid Admin ID or password';
    return;
  }

  const adminUser = resolveKnownUserByLoginId('admin', id);
  localStorage.setItem('af_session_user', JSON.stringify(adminUser));
  redirectTo(roleToPage('admin'));
}
 
function doLogin() {
  const idInp = $id('loginId');
  const pwInp = $id('loginPassword');
  const idErr = $id('idError');
  const pwErr = $id('pwError');
  if (!idInp || !pwInp || !idErr || !pwErr) return;

  const rawId = idInp.value.trim();
  const loginId = rawId.toUpperCase();
  const pw = pwInp.value;
 
  idErr.textContent = '';
  pwErr.textContent = '';
 
  // basic validation
  if (!loginId) { idErr.textContent = 'Please enter your ID'; return; }
  if (!pw)    { pwErr.textContent = 'Please enter a password'; return; }
 
  // Student ID must be numbers only
  if (loginRole === 'student' && !/^\d+$/.test(rawId)) {
    idErr.textContent = 'Student ID must contain numbers only';
    return;
  }

  // Student/Faculty: must exist in registered users OR known demo users
  let user = resolveRegisteredUserByLoginId(loginRole, loginId) || resolveKnownUserByLoginId(loginRole, loginId);
  if (!user) {
    idErr.textContent = `No ${loginRole} account found. Please Sign Up first.`;
    return;
  }
  if (user.password !== pw) {
    pwErr.textContent = 'Incorrect password';
    return;
  }
 
  // show loading state for a tiny bit (makes it feel more real)
  const btn = $id('loginBtn');
  if (!btn) return;
  btn.classList.add('loading');
  btn.querySelector('.btn-text').textContent = 'Signing in…';
 
  setTimeout(() => {
    btn.classList.remove('loading');
    btn.querySelector('.btn-text').textContent = 'Sign In';
    app.currentUser = user;
    // save session (store full user so it also works for "any email/password" temp users)
    localStorage.setItem('af_session_user', JSON.stringify(user));
    redirectTo(roleToPage(user.role));
  }, 700);
}

function doSignup() {
  const role = loginRole;
  const idInp = $id('signupId');
  const nameInp = $id('signupName');
  const pwInp = $id('signupPassword');
  const idErr = $id('signupIdError');
  const nameErr = $id('signupNameError');
  const pwErr = $id('signupPwError');
  if (!idInp || !nameInp || !pwInp || !idErr || !nameErr || !pwErr) return;

  idErr.textContent = '';
  nameErr.textContent = '';
  pwErr.textContent = '';

  if (role === 'admin') {
    idErr.textContent = 'Admin signup is disabled';
    return;
  }

  const loginId = idInp.value.trim().toUpperCase();
  const name = nameInp.value.trim();
  const pw = pwInp.value;

  if (!loginId) { idErr.textContent = 'Please enter an ID'; return; }
  if (role === 'student' && !/^\d+$/.test(loginId)) { idErr.textContent = 'Student ID must contain numbers only'; return; }
  if (!name) { nameErr.textContent = 'Please enter your name'; return; }
  if (!pw) { pwErr.textContent = 'Please create a password'; return; }
  if (pw.length < 4) { pwErr.textContent = 'Password should be at least 4 characters'; return; }

  // prevent duplicate with known demo IDs too
  if (resolveKnownUserByLoginId(role, loginId)) {
    idErr.textContent = 'This ID is already reserved';
    return;
  }

  const users = loadRegisteredUsers();
  if (users.some(u => u.role === role && u.loginId === loginId)) {
    idErr.textContent = 'This ID is already registered';
    return;
  }

  const user = {
    id: (role === 'student' ? 'u_' : 'f_') + uid(),
    role,
    loginId,
    password: pw,
    name,
    avatar: initials(name),
    ...(role === 'student' ? { rollNo: loginId } : { dept: 'Faculty', facultyId: loginId }),
  };

  users.push(user);
  saveRegisteredUsers(users);
  toast('Account created! Now log in.', 'success');

  // move to login mode and prefill
  setAuthMode('login');
  const loginIdEl = $id('loginId');
  const loginPwEl = $id('loginPassword');
  if (loginIdEl) loginIdEl.value = loginId;
  if (loginPwEl) loginPwEl.value = '';
  if (loginPwEl) loginPwEl.focus();
}
 
function doLogout() {
  app.currentUser = null;
  localStorage.removeItem('af_session_user');
  redirectTo('login.html');
}
on($id('logoutBtn'), 'click', doLogout);
 
// session restore (only works for known users)
function tryRestoreSession() {
  try {
    const raw = localStorage.getItem('af_session_user');
    if (!raw) return false;
    const u = JSON.parse(raw);
    if (!u || !u.role || !u.id) return false;
    // if it matches a known demo user, prefer that canonical object (has roll/dept etc)
    const known = getKnownUsersActive().find(x => x.id === u.id && x.role === u.role);
    app.currentUser = known || u;
    return true;
  } catch(e) { return false; }
}
 
// =================================
// LAUNCH APP
// =================================
function launchApp() {
  const login = $id('loginScreen');
  if (login) login.style.display = 'none';
  const shell = $id('appShell');
  if (!shell) return;
  shell.style.display = 'flex';
  shell.style.animation = 'fadeUp 0.4s cubic-bezier(0.34,1.56,0.64,1) both';
 
  const u = app.currentUser;
  const av = $id('sidebarAvatar');
  av.textContent = u.avatar;
  // give admin a different color avatar
  if (u.role === 'admin') av.classList.add('role-admin');
  else av.classList.remove('role-admin');
 
  $id('sidebarName').textContent = u.name;
  $id('sidebarRole').textContent =
    u.role === 'faculty' ? (u.dept || 'Faculty') :
    u.role === 'admin'   ? 'Administrator' :
    (u.rollNo || 'Student');
 
  buildSidebarNav();
  seedDataIfEmpty();
 
  // where to go after login depending on role
  if (u.role === 'admin') navigateTo('a-dashboard');
  else if (u.role === 'faculty') navigateTo('f-dashboard');
  else navigateTo('s-dashboard');
}
 
// =================================
// SIDEBAR NAV ITEMS PER ROLE
// students get limited access, faculty gets more, admin gets everything
// =================================
 
const studentNavItems = [
  // students can only see their own stuff
  { id: 's-dashboard',   label: 'Dashboard',   icon: `<rect x="2" y="2" width="8" height="8" rx="1.5" fill="currentColor"/><rect x="12" y="2" width="8" height="8" rx="1.5" fill="currentColor" opacity="0.4"/><rect x="2" y="12" width="8" height="8" rx="1.5" fill="currentColor" opacity="0.4"/><rect x="12" y="12" width="8" height="8" rx="1.5" fill="currentColor"/>`, vb:'22' },
  { id: 's-assignments', label: 'Assignments', icon: `<path d="M5 3h12a2 2 0 012 2v12a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2z" stroke="currentColor" stroke-width="1.5"/><path d="M8 8h6M8 11h6M8 14h4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>`, vb:'22' },
  { id: 's-calendar',    label: 'Calendar',    icon: `<rect x="3" y="5" width="16" height="14" rx="2" stroke="currentColor" stroke-width="1.5"/><path d="M3 9h16M8 3v4M14 3v4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>`, vb:'22' },
  // subjects - student can add/manage their own
  { id: 's-subjects',    label: 'Subjects',    icon: `<path d="M4 4h6v6H4zM12 4h6v6h-6zM4 12h6v6H4zM12 12h6v6h-6z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>`, vb:'22' },
  // student can only see feedback given TO them
  { id: 's-feedback',    label: 'My Feedback', icon: `<path d="M3 3h16a1 1 0 011 1v9a1 1 0 01-1 1H6l-4 4V4a1 1 0 011-1z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>`, vb:'22' },
  // student CANNOT see: other students' work, admin stuff, system stats
];
 
const facultyNavItems = [
  // faculty can see everything students can, plus review and manage students
  { id: 'f-dashboard',  label: 'Dashboard',         icon: `<rect x="2" y="2" width="8" height="8" rx="1.5" fill="currentColor"/><rect x="12" y="2" width="8" height="8" rx="1.5" fill="currentColor" opacity="0.4"/><rect x="2" y="12" width="8" height="8" rx="1.5" fill="currentColor" opacity="0.4"/><rect x="12" y="12" width="8" height="8" rx="1.5" fill="currentColor"/>`, vb:'22' },
  { id: 'f-assign',     label: 'Assign Work',        icon: `<path d="M8 2v12M2 8h12" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>`, vb:'16' },
  { id: 'f-review',     label: 'Review Assignments', icon: `<path d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>`, vb:'24' },
  { id: 'f-students',   label: 'Students',           icon: `<path d="M16 11c1.657 0 3-1.343 3-3S17.657 5 16 5M6 11c-1.657 0-3-1.343-3-3S4.343 5 6 5M20 19c0-2.21-1.79-4-4-4H8c-2.21 0-4 1.79-4 4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><circle cx="12" cy="8" r="3" stroke="currentColor" stroke-width="1.5"/>`, vb:'24' },
  { id: 'f-feedback',   label: 'Feedback Given',     icon: `<path d="M3 3h16a1 1 0 011 1v9a1 1 0 01-1 1H6l-4 4V4a1 1 0 011-1z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>`, vb:'22' },
  // faculty CANNOT see: admin panel, system settings, user management
];
 
const adminNavItems = [
  // admin can see literally everything
  { id: 'a-dashboard',  label: 'Overview',        icon: `<rect x="2" y="2" width="8" height="8" rx="1.5" fill="currentColor"/><rect x="12" y="2" width="8" height="8" rx="1.5" fill="currentColor" opacity="0.4"/><rect x="2" y="12" width="8" height="8" rx="1.5" fill="currentColor" opacity="0.4"/><rect x="12" y="12" width="8" height="8" rx="1.5" fill="currentColor"/>`, vb:'22' },
  { id: 'a-users',      label: 'Manage Users',    icon: `<path d="M16 11c1.657 0 3-1.343 3-3S17.657 5 16 5M6 11c-1.657 0-3-1.343-3-3S4.343 5 6 5M20 19c0-2.21-1.79-4-4-4H8c-2.21 0-4 1.79-4 4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><circle cx="12" cy="8" r="3" stroke="currentColor" stroke-width="1.5"/>`, vb:'24' },
  { id: 'a-assignments',label: 'All Assignments', icon: `<path d="M5 3h12a2 2 0 012 2v12a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2z" stroke="currentColor" stroke-width="1.5"/><path d="M8 8h6M8 11h6M8 14h4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>`, vb:'22' },
  { id: 'a-feedback',   label: 'All Feedback',    icon: `<path d="M3 3h16a1 1 0 011 1v9a1 1 0 01-1 1H6l-4 4V4a1 1 0 011-1z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>`, vb:'22' },
  { id: 'a-logs',       label: 'Activity Logs',   icon: `<path d="M3 6h14M3 10h10M3 14h7" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>`, vb:'22' },
];
 
function buildSidebarNav() {
  const nav = document.getElementById('sidebarNav');
  const role = app.currentUser.role;
  const items = role === 'admin' ? adminNavItems : role === 'faculty' ? facultyNavItems : studentNavItems;
 
  nav.innerHTML = items.map(item => `
    <button class="nav-link" data-page="${item.id}">
      <svg viewBox="0 0 ${item.vb} ${item.vb}" fill="none" width="17" height="17">${item.icon}</svg>
      <span>${item.label}</span>
    </button>
  `).join('');
 
  nav.querySelectorAll('.nav-link').forEach(btn => {
    btn.addEventListener('click', () => navigateTo(btn.dataset.page));
  });
}
 
function setActiveNav(pageId) {
  document.querySelectorAll('.nav-link').forEach(b => {
    b.classList.toggle('active', b.dataset.page === pageId);
  });
}
 
// page title config
const pageMeta = {
  's-dashboard':   ['Dashboard', 'Your academic overview'],
  's-assignments': ['My Assignments', 'Track and manage your assignments'],
  's-calendar':    ['Calendar', 'Deadlines by date'],
  's-subjects':    ['Subjects', 'Manage your subjects'],
  's-feedback':    ['My Feedback', 'Feedback from faculty'],
  'f-dashboard':   ['Faculty Dashboard', 'Overview of all students'],
  'f-assign':      ['Assign Work', 'Create assignments for students'],
  'f-review':      ['Review Assignments', 'Browse and give feedback on student work'],
  'f-students':    ['Students', 'All enrolled students'],
  'f-feedback':    ['Feedback Given', 'All feedback you have submitted'],
  'a-dashboard':   ['Admin Overview', 'System-wide statistics'],
  'a-users':       ['Manage Users', 'All users in the system'],
  'a-assignments': ['All Assignments', 'Every assignment across all students'],
  'a-feedback':    ['All Feedback', 'All feedback in the system'],
  'a-logs':        ['Activity Logs', 'System activity log'],
};
 
function navigateTo(pageId) {
  app.currentPage = pageId;
  setActiveNav(pageId);
 
  const meta = pageMeta[pageId] || ['Page', ''];
  document.getElementById('tbarTitle').textContent = meta[0];
  document.getElementById('tbarSub').textContent = meta[1];
 
  const topBtn = document.getElementById('topbarAction');
  topBtn.style.display = 'none';
  topBtn.onclick = null;
 
  const body = document.getElementById('pageBody');
  body.style.opacity = '0';
  body.style.transform = 'translateY(8px)';
 
  setTimeout(() => {
    renderPage(pageId, body);
    body.style.transition = 'opacity 0.25s ease, transform 0.25s ease';
    body.style.opacity = '1';
    body.style.transform = 'translateY(0)';
  }, 60);
}
 
function renderPage(pageId, body) {
  const handlers = {
    's-dashboard':   renderStudentDashboard,
    's-assignments': renderStudentAssignments,
    's-calendar':    renderStudentCalendar,
    's-subjects':    renderStudentSubjects,
    's-feedback':    renderStudentFeedback,
    'f-dashboard':   renderFacultyDashboard,
    'f-assign':      renderFacultyAssign,
    'f-review':      renderFacultyReview,
    'f-students':    renderFacultyStudents,
    'f-feedback':    renderFacultyFeedbackPage,
    'a-dashboard':   renderAdminDashboard,
    'a-users':       renderAdminUsers,
    'a-assignments': renderAdminAssignments,
    'a-feedback':    renderAdminFeedback,
    'a-logs':        renderAdminLogs,
  };
  if (handlers[pageId]) handlers[pageId](body);
}
 
// =================================
// STUDENT PAGES
// students can only see their own assignments, calendar, subjects, feedback
// they cannot see other students' work or admin stuff
// =================================
 
function renderStudentDashboard(body) {
  const me = app.currentUser;
  const myAssigns = app.assignments.filter(a => a.ownerId === me.id);
  const completed = myAssigns.filter(a => a.status === 'completed');
  const pending   = myAssigns.filter(a => a.status === 'pending' && !isOverdue(a));
  const inProg    = myAssigns.filter(a => a.status === 'in-progress');
  const overdue   = myAssigns.filter(a => isOverdue(a));
 
  const pct = myAssigns.length ? Math.round(completed.length / myAssigns.length * 100) : 0;
 
  const upcoming = myAssigns
    .filter(a => a.status !== 'completed' && a.dueDate)
    .map(a => ({ ...a, dl: daysLeft(a.dueDate) }))
    .filter(a => a.dl !== null && a.dl >= 0 && a.dl <= 14)
    .sort((a,b) => a.dl - b.dl)
    .slice(0, 6);
 
  const myFeedbacks = app.feedback.filter(f => {
    const asgn = app.assignments.find(a => a.id === f.assignmentId);
    return asgn && asgn.ownerId === me.id;
  });
 
  const topBtn = document.getElementById('topbarAction');
  topBtn.style.display = 'none';
  topBtn.onclick = null;
 
  const nb = document.getElementById('notifBadge');
  const notifCount = overdue.length + myFeedbacks.filter(f => !f.seenByStudent).length;
  nb.style.display = notifCount > 0 ? 'block' : 'none';
 
  body.innerHTML = `
    <div class="stats-row">
      <div class="scard c-total">
        <div class="scard-icon"><svg viewBox="0 0 22 22" fill="none"><path d="M5 3h12a2 2 0 012 2v12a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2z" stroke="currentColor" stroke-width="1.5"/></svg></div>
        <div><span class="scard-val">${myAssigns.length}</span><span class="scard-lbl">Total</span></div>
      </div>
      <div class="scard c-pend">
        <div class="scard-icon"><svg viewBox="0 0 22 22" fill="none"><circle cx="11" cy="11" r="8" stroke="currentColor" stroke-width="1.5"/><path d="M11 7v4l3 3" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg></div>
        <div><span class="scard-val">${pending.length}</span><span class="scard-lbl">Pending</span></div>
      </div>
      <div class="scard c-prog">
        <div class="scard-icon"><svg viewBox="0 0 22 22" fill="none"><path d="M11 2L2 7l9 5 9-5-9-5zM2 17l9 5 9-5M2 12l9 5 9-5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg></div>
        <div><span class="scard-val">${inProg.length}</span><span class="scard-lbl">In Progress</span></div>
      </div>
      <div class="scard c-done">
        <div class="scard-icon"><svg viewBox="0 0 22 22" fill="none"><path d="M19 6L9 16l-5-5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></div>
        <div><span class="scard-val">${completed.length}</span><span class="scard-lbl">Done</span></div>
      </div>
    </div>
 
    ${overdue.length > 0 ? `
    <div class="panel" style="border-color:var(--red-soft);margin-bottom:18px">
      <div class="panel-head" style="background:var(--red-soft)">
        <h3 style="color:var(--red)">⚠ ${overdue.length} Overdue Assignment${overdue.length>1?'s':''}</h3>
      </div>
      <div class="panel-body" style="display:flex;flex-wrap:wrap;gap:8px;">
        ${overdue.map(a=>`<span style="background:var(--red-soft);color:var(--red);padding:4px 10px;border-radius:99px;font-size:0.78rem;font-weight:600;cursor:pointer" data-id="${a.id}">${esc(a.title)}</span>`).join('')}
      </div>
    </div>` : ''}
 
    <div class="two-col" style="margin-bottom:18px">
      <div class="panel">
        <div class="panel-head"><h3>Upcoming Deadlines</h3><span class="badge">${upcoming.length}</span></div>
        <div class="panel-body">
          ${upcoming.length === 0
            ? `<div class="empty-sm">No upcoming deadlines 🎉</div>`
            : upcoming.map(a => {
                const dlCls = a.dl <= 1 ? 'd-urg' : a.dl <= 3 ? 'd-soon' : 'd-ok';
                const dlTxt = a.dl === 0 ? 'Today' : a.dl === 1 ? 'Tomorrow' : `${a.dl}d left`;
                return `<div class="upcoming-item up-${a.priority}" data-id="${a.id}">
                  <span class="up-title">${esc(a.title)}</span>
                  <span class="up-due">${fmtDate(a.dueDate)}</span>
                  <span class="up-days ${dlCls}">${dlTxt}</span>
                </div>`;
              }).join('')
          }
        </div>
      </div>
 
      <div class="panel" style="text-align:center">
        <div class="panel-head"><h3>Completion</h3></div>
        <div class="panel-body">
          <div class="ring-wrap">
            <svg class="prog-ring" viewBox="0 0 110 110">
              <circle class="ring-track" cx="55" cy="55" r="45" fill="none" stroke-width="7"/>
              <circle class="ring-arc" cx="55" cy="55" r="45" fill="none" stroke-width="7" id="ringArc"/>
            </svg>
            <div class="ring-center">
              <span class="ring-pct" id="ringPct">0%</span>
              <span class="ring-lbl">done</span>
            </div>
          </div>
        </div>
      </div>
    </div>
 
    <div class="two-col">
      <div class="panel">
        <div class="panel-head"><h3>Recent Activity</h3></div>
        <div class="panel-body">
          ${app.activities.length === 0
            ? `<div class="empty-sm">Nothing yet</div>`
            : app.activities.slice(0,8).map(a => {
                const t = new Date(a.time).toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit'});
                return `<div class="act-item"><span class="act-dot"></span><span class="act-text">${a.text}</span><span class="act-time">${t}</span></div>`;
              }).join('')
          }
        </div>
      </div>
      <div class="panel">
        <div class="panel-head"><h3>By Subject</h3></div>
        <div class="panel-body">
          ${buildSubjectBars(myAssigns)}
        </div>
      </div>
    </div>
  `;
 
  setTimeout(() => {
    const circ = 2 * Math.PI * 45;
    const arc = document.getElementById('ringArc');
    const pctEl = document.getElementById('ringPct');
    if (arc) {
      arc.style.strokeDasharray = circ;
      arc.style.strokeDashoffset = circ - (pct / 100) * circ;
    }
    if (pctEl) pctEl.textContent = pct + '%';
  }, 120);
 
  body.querySelectorAll('[data-id]').forEach(el => {
    el.addEventListener('click', () => openDetailModal(el.dataset.id));
  });
}
 
function buildSubjectBars(assigns) {
  if (app.subjects.length === 0) return `<div class="empty-sm">No subjects yet</div>`;
  const maxCount = Math.max(...app.subjects.map(s => assigns.filter(a=>a.subjectId===s.id).length), 1);
  return app.subjects.map(s => {
    const rel = assigns.filter(a=>a.subjectId===s.id);
    const done = rel.filter(a=>a.status==='completed').length;
    const w = rel.length ? Math.round(rel.length/maxCount*100) : 0;
    return `<div class="subj-bar-item">
      <div class="sbr-hd"><span class="sbr-nm">${esc(s.name)}</span><span class="sbr-ct">${done}/${rel.length}</span></div>
      <div class="sbr-track"><div class="sbr-fill" style="width:${w}%;background:${s.color}"></div></div>
    </div>`;
  }).join('');
}
 
function renderStudentAssignments(body) {
  const topBtn = document.getElementById('topbarAction');
  topBtn.style.display = 'none';
  topBtn.onclick = null;
 
  const me = app.currentUser;
  let filtered = getFilteredAssigns(me.id);
 
  body.innerHTML = `
    <div class="filter-bar">
      <div class="ftabs">
        ${['all','pending','in-progress','completed','overdue'].map(f =>
          `<button class="ftab${app.filterTab===f?' active':''}" data-f="${f}">${f==='in-progress'?'In Progress':f.charAt(0).toUpperCase()+f.slice(1)}</button>`
        ).join('')}
      </div>
      <select class="sort-sel" id="sortSel">
        <option value="deadline-asc" ${app.sortMode==='deadline-asc'?'selected':''}>Deadline ↑</option>
        <option value="deadline-desc" ${app.sortMode==='deadline-desc'?'selected':''}>Deadline ↓</option>
        <option value="priority-high" ${app.sortMode==='priority-high'?'selected':''}>Priority High</option>
        <option value="name-asc" ${app.sortMode==='name-asc'?'selected':''}>Name A–Z</option>
      </select>
    </div>
    <div id="assignsContainer"></div>
  `;
 
  renderAssignsContainer(filtered, body.querySelector('#assignsContainer'));
 
  body.querySelectorAll('.ftab').forEach(btn => {
    btn.addEventListener('click', () => {
      app.filterTab = btn.dataset.f;
      body.querySelectorAll('.ftab').forEach(b=>b.classList.toggle('active', b.dataset.f===app.filterTab));
      renderAssignsContainer(getFilteredAssigns(me.id), body.querySelector('#assignsContainer'));
    });
  });
 
  body.querySelector('#sortSel').addEventListener('change', e => {
    app.sortMode = e.target.value;
    renderAssignsContainer(getFilteredAssigns(me.id), body.querySelector('#assignsContainer'));
  });
}
 
function getFilteredAssigns(ownerId) {
  const search = document.getElementById('globalSearch')?.value.toLowerCase() || '';
  let list = app.assignments.filter(a => a.ownerId === ownerId);
  if (search) list = list.filter(a => a.title.toLowerCase().includes(search));
  if (app.filterTab !== 'all') {
    if (app.filterTab === 'overdue') list = list.filter(a => isOverdue(a));
    else list = list.filter(a => a.status === app.filterTab);
  }
  list.sort((a,b) => {
    if (app.sortMode === 'deadline-asc')  return (a.dueDate||'').localeCompare(b.dueDate||'');
    if (app.sortMode === 'deadline-desc') return (b.dueDate||'').localeCompare(a.dueDate||'');
    if (app.sortMode === 'priority-high') { const m={high:0,medium:1,low:2}; return m[a.priority]-m[b.priority]; }
    return a.title.localeCompare(b.title);
  });
  return list;
}
 
function renderAssignsContainer(list, container) {
  if (list.length === 0) {
    container.innerHTML = `<div class="empty-pg">
      <svg viewBox="0 0 70 70" fill="none" width="64"><rect x="12" y="8" width="46" height="54" rx="5" stroke="currentColor" stroke-width="1.5"/><path d="M22 24h26M22 32h26M22 40h16" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>
      <h3>Nothing here</h3>
      <p>No assignments found for this filter. Your faculty will add assignments for you.</p>
    </div>`;
    return;
  }
  container.innerHTML = `<div class="assign-grid">${list.map(buildAssignCard).join('')}</div>`;
  container.querySelectorAll('.a-card').forEach(c => {
    c.addEventListener('click', () => openDetailModal(c.dataset.id));
  });
}
 
function buildAssignCard(a) {
  const sub = getSubject(a.subjectId);
  const subTag = sub
    ? `<div class="a-sub-tag" style="background:${sub.color}1A;color:${sub.color}">
         <span class="a-sub-dot" style="background:${sub.color}"></span>${esc(sub.name)}
       </div>`
    : '';
  let statusStr = a.status, statusCls = `s-${a.status}`;
  if (isOverdue(a)) { statusStr = 'overdue'; statusCls = 's-overdue'; }
 
  const dl = daysLeft(a.dueDate);
  let dueStr = fmtDate(a.dueDate);
  if (dl === 0) dueStr = 'Due Today';
  else if (dl === 1) dueStr = 'Due Tomorrow';
  else if (dl !== null && dl < 0) dueStr = `${Math.abs(dl)}d overdue`;
 
  const prog = a.progress || 0;
  const fbs = getFeedback(a.id);
  const fbTag = fbs.length > 0
    ? `<div class="fb-indicator"><svg viewBox="0 0 14 14" fill="none"><path d="M2 2h10a1 1 0 011 1v6a1 1 0 01-1 1H4l-3 3V3a1 1 0 011-1z" stroke="currentColor" stroke-width="1.3"/></svg>${fbs.length} feedback</div>`
    : '';
 
  return `<div class="a-card p-${a.priority}" data-id="${a.id}">
    <div class="a-card-top">
      <div class="a-card-title">${esc(a.title)}</div>
      <span class="ppill p-${a.priority}">${a.priority}</span>
    </div>
    ${subTag}
    <div class="a-card-meta">
      <span class="a-due-label">
        <svg viewBox="0 0 14 14" fill="none"><rect x="1" y="3" width="12" height="10" rx="1.5" stroke="currentColor" stroke-width="1.3"/><path d="M1 6h12M5 1v3M9 1v3" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>
        ${dueStr}
      </span>
      <span class="schip ${statusCls}">${statusStr.replace('-',' ')}</span>
    </div>
    ${fbTag}
    <div class="a-prog-bar"><div class="a-prog-fill ${prog===100?'full':''}" style="width:${prog}%"></div></div>
  </div>`;
}
 
function renderStudentCalendar(body) {
  const me = app.currentUser;
  body.innerHTML = `
    <div class="cal-layout">
      <div class="cal-box">
        <div class="cal-hdr">
          <button class="cal-nav-btn" id="calPrev"><svg viewBox="0 0 16 16" fill="none" width="13"><path d="M10 3L5 8l5 5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
          <h3 id="calTitle"></h3>
          <button class="cal-nav-btn" id="calNext"><svg viewBox="0 0 16 16" fill="none" width="13"><path d="M6 3l5 5-5 5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
        </div>
        <div class="cal-wd-row"><span>Sun</span><span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span><span>Sat</span></div>
        <div class="cal-cells" id="calCells"></div>
      </div>
      <div class="cal-side">
        <h3 id="calSideTitle">Select a date</h3>
        <p style="font-size:0.78rem;color:var(--text3)" id="calSideHint">Click a date to see due assignments</p>
        <div class="cal-day-items" id="calDayItems"></div>
      </div>
    </div>
  `;
  drawCalendar(me.id, body);
 
  body.querySelector('#calPrev').addEventListener('click', () => {
    app.calMonth--; if(app.calMonth<0){app.calMonth=11;app.calYear--;}
    drawCalendar(me.id, body);
  });
  body.querySelector('#calNext').addEventListener('click', () => {
    app.calMonth++; if(app.calMonth>11){app.calMonth=0;app.calYear++;}
    drawCalendar(me.id, body);
  });
}
 
function drawCalendar(ownerId, body) {
  const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  const y = app.calYear, m = app.calMonth;
  document.getElementById('calTitle').textContent = MONTHS[m] + ' ' + y;
 
  const myAssigns = app.assignments.filter(a => a.ownerId === ownerId && a.dueDate);
  const dateMap = {};
  myAssigns.forEach(a => {
    if (!dateMap[a.dueDate]) dateMap[a.dueDate] = [];
    dateMap[a.dueDate].push(a);
  });
 
  const firstDay = new Date(y, m, 1).getDay();
  const daysInMonth = new Date(y, m+1, 0).getDate();
  const today = new Date(); today.setHours(0,0,0,0);
  const todayStr = today.toISOString().split('T')[0];
 
  let html = '';
  // padding for first row
  for (let i = 0; i < firstDay; i++) {
    html += `<div class="cal-cell other-m"></div>`;
  }
  for (let d = 1; d <= daysInMonth; d++) {
    const ds = `${y}-${String(m+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
    const isToday = ds === todayStr;
    const isSel = ds === app.calSelDate;
    const dayItems = dateMap[ds] || [];
 
    html += `<div class="cal-cell${isToday?' is-today':''}${isSel?' is-sel':''}" data-ds="${ds}">
      <div class="cal-dnum">${d}</div>
      <div class="cal-dots">
        ${dayItems.slice(0,3).map(a => {
          const sub = getSubject(a.subjectId);
          const c = sub ? sub.color : 'var(--accent)';
          return `<div class="cal-dot-lbl" style="background:${c}">${esc(a.title)}</div>`;
        }).join('')}
        ${dayItems.length > 3 ? `<div style="font-size:0.55rem;color:var(--text3);padding-left:4px">+${dayItems.length-3} more</div>` : ''}
      </div>
    </div>`;
  }
 
  document.getElementById('calCells').innerHTML = html;
 
  document.querySelectorAll('.cal-cell[data-ds]').forEach(cell => {
    cell.addEventListener('click', () => {
      app.calSelDate = cell.dataset.ds;
      drawCalendar(ownerId, body);
      // show sidebar items
      const selAssigns = dateMap[app.calSelDate] || [];
      document.getElementById('calSideTitle').textContent = fmtDate(app.calSelDate);
      document.getElementById('calSideHint').textContent = selAssigns.length ? `${selAssigns.length} assignment(s) due` : 'No assignments due on this date';
      document.getElementById('calDayItems').innerHTML = selAssigns.map(a => {
        const sub = getSubject(a.subjectId);
        const c = sub ? sub.color : 'var(--accent)';
        return `<div class="cal-day-item" style="border-left-color:${c}" data-id="${a.id}">
          <div class="cdi-t">${esc(a.title)}</div>
          <div class="cdi-s">${sub ? esc(sub.name) : 'No subject'} · <span class="schip s-${a.status}" style="font-size:0.65rem">${a.status.replace('-',' ')}</span></div>
        </div>`;
      }).join('');
      document.querySelectorAll('.cal-day-item[data-id]').forEach(el => {
        el.addEventListener('click', () => openDetailModal(el.dataset.id));
      });
    });
  });
}
 
function renderStudentSubjects(body) {
  const topBtn = document.getElementById('topbarAction');
  topBtn.style.display = 'inline-flex';
  topBtn.innerHTML = `<svg viewBox="0 0 16 16" fill="none" width="13"><path d="M8 2v12M2 8h12" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg> Add Subject`;
  topBtn.onclick = () => openSubjectModal();
 
  const me = app.currentUser;
  const myAssigns = app.assignments.filter(a => a.ownerId === me.id);
 
  const renderGrid = () => {
    const container = body.querySelector('#subjContainer');
    if (app.subjects.length === 0) {
      container.innerHTML = `<div class="empty-pg">
        <svg viewBox="0 0 70 70" fill="none" width="60"><rect x="5" y="5" width="25" height="25" rx="4" stroke="currentColor" stroke-width="1.5"/><rect x="40" y="5" width="25" height="25" rx="4" stroke="currentColor" stroke-width="1.5"/><rect x="5" y="40" width="25" height="25" rx="4" stroke="currentColor" stroke-width="1.5"/><rect x="40" y="40" width="25" height="25" rx="4" stroke="currentColor" stroke-width="1.5"/></svg>
        <h3>No subjects yet</h3><p>Add subjects to organize your assignments</p>
      </div>`;
      return;
    }
    container.innerHTML = `<div class="subj-grid">${app.subjects.map(s => {
      const rel = myAssigns.filter(a => a.subjectId === s.id);
      const done = rel.filter(a => a.status==='completed').length;
      const pct = rel.length ? Math.round(done/rel.length*100) : 0;
      return `<div class="subj-card">
        <div class="subj-card-top-bar" style="background:${s.color}"></div>
        <div class="subj-card-hd">
          <div class="subj-icon" style="background:${s.color}">${initials(s.name)}</div>
          <button class="subj-del-btn" data-id="${s.id}">
            <svg viewBox="0 0 14 14" fill="none" width="11"><path d="M2 2l10 10M12 2L2 12" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>
          </button>
        </div>
        <div class="subj-nm">${esc(s.name)}</div>
        <div class="subj-ct">${rel.length} assignment${rel.length!==1?'s':''} · ${done} done</div>
        <div class="subj-prog-row">
          <div class="subj-prog-hd"><span>Progress</span><span>${pct}%</span></div>
          <div class="subj-prog-track"><div class="subj-prog-fill" style="width:${pct}%;background:${s.color}"></div></div>
        </div>
      </div>`;
    }).join('')}</div>`;
    container.querySelectorAll('.subj-del-btn').forEach(btn => {
      btn.addEventListener('click', e => {
        e.stopPropagation();
        const id = btn.dataset.id;
        if (myAssigns.some(a => a.subjectId === id)) { toast('Remove assignments using this subject first', 'error'); return; }
        app.subjects = app.subjects.filter(s => s.id !== id);
        persist();
        renderGrid();
        toast('Subject removed', 'info');
      });
    });
  };
 
  body.innerHTML = `<div id="subjContainer"></div>`;
  renderGrid();
}
 
function renderStudentFeedback(body) {
  const me = app.currentUser;
  const myFeedbacks = app.feedback.filter(f => {
    const asgn = app.assignments.find(a => a.id === f.assignmentId);
    return asgn && asgn.ownerId === me.id;
  });
 
  myFeedbacks.forEach(f => { f.seenByStudent = true; });
  persist();
  document.getElementById('notifBadge').style.display = 'none';
 
  if (myFeedbacks.length === 0) {
    body.innerHTML = `<div class="empty-pg">
      <svg viewBox="0 0 70 70" fill="none" width="64"><path d="M10 10h50a3 3 0 013 3v32a3 3 0 01-3 3H20L10 58V13a3 3 0 013-3z" stroke="currentColor" stroke-width="1.5"/></svg>
      <h3>No feedback yet</h3>
      <p>Your faculty hasn't reviewed anything yet</p>
    </div>`;
    return;
  }
 
  body.innerHTML = `
    <div style="display:flex;flex-direction:column;gap:14px">
      ${myFeedbacks.map(f => {
        const asgn = app.assignments.find(a => a.id === f.assignmentId);
        if (!asgn) return '';
        const faculty = findUserById(f.facultyId);
        const sub = getSubject(asgn.subjectId);
        const ts = new Date(f.timestamp).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'});
        return `<div class="panel" style="cursor:pointer" data-id="${asgn.id}">
          <div class="panel-head">
            <div>
              ${sub?`<div style="display:inline-flex;align-items:center;gap:4px;font-size:0.7rem;font-weight:600;padding:2px 8px;border-radius:99px;background:${sub.color}1A;color:${sub.color};margin-bottom:4px">${esc(sub.name)}</div>`:''}
              <h3>${esc(asgn.title)}</h3>
            </div>
            ${f.grade?`<span style="background:var(--green-soft);color:var(--green);font-size:0.78rem;font-weight:700;padding:3px 10px;border-radius:99px">${esc(f.grade)}</span>`:''}
          </div>
          <div class="panel-body">
            <p style="font-size:0.86rem;color:var(--text2);line-height:1.65;margin-bottom:10px">${esc(f.comment)}</p>
            ${f.statusUpdate?`<span class="schip s-${f.statusUpdate}" style="margin-right:6px">${f.statusUpdate.replace('-',' ')}</span>`:''}
            <span style="font-size:0.7rem;color:var(--text3)">By ${faculty?esc(faculty.name):'Faculty'} · ${ts}</span>
          </div>
        </div>`;
      }).join('')}
    </div>
  `;
 
  body.querySelectorAll('[data-id]').forEach(el => {
    el.addEventListener('click', () => openDetailModal(el.dataset.id));
  });
}
 
// =================================
// FACULTY PAGES
// faculty can see all students work and give feedback
// they cannot see admin things
// =================================
 
function renderFacultyDashboard(body) {
  const topBtn = document.getElementById('topbarAction');
  topBtn.style.display = 'inline-flex';
  topBtn.innerHTML = `<svg viewBox="0 0 16 16" fill="none" width="13"><path d="M8 2v12M2 8h12" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg> Assign Work`;
  topBtn.onclick = () => navigateTo('f-assign');

  const allStudents = getAllUsersActive().filter(u => u.role === 'student');
  const allAssigns  = app.assignments;
  const myFeedbacks = app.feedback.filter(f => f.facultyId === app.currentUser.id);
  const pending     = allAssigns.filter(a => a.status !== 'completed' && !isOverdue(a));
  const overdue     = allAssigns.filter(a => isOverdue(a));
  const needFeedback = allAssigns.filter(a =>
    a.status === 'completed' && !app.feedback.some(f => f.assignmentId === a.id)
  );
 
  body.innerHTML = `
    <div class="stats-row">
      <div class="scard c-total">
        <div class="scard-icon"><svg viewBox="0 0 22 22" fill="none"><circle cx="11" cy="8" r="3.5" stroke="currentColor" stroke-width="1.5"/><path d="M4 19c0-3.866 3.134-7 7-7s7 3.134 7 7" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg></div>
        <div><span class="scard-val">${allStudents.length}</span><span class="scard-lbl">Students</span></div>
      </div>
      <div class="scard c-pend">
        <div class="scard-icon"><svg viewBox="0 0 22 22" fill="none"><path d="M5 3h12a2 2 0 012 2v12a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2z" stroke="currentColor" stroke-width="1.5"/></svg></div>
        <div><span class="scard-val">${allAssigns.length}</span><span class="scard-lbl">All Assignments</span></div>
      </div>
      <div class="scard c-prog">
        <div class="scard-icon"><svg viewBox="0 0 22 22" fill="none"><path d="M3 3h16a1 1 0 011 1v9a1 1 0 01-1 1H6l-4 4V4a1 1 0 011-1z" stroke="currentColor" stroke-width="1.5"/></svg></div>
        <div><span class="scard-val">${myFeedbacks.length}</span><span class="scard-lbl">My Feedback</span></div>
      </div>
      <div class="scard c-done">
        <div class="scard-icon"><svg viewBox="0 0 22 22" fill="none"><path d="M3 6h14M3 10h10M3 14h7" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg></div>
        <div><span class="scard-val">${needFeedback.length}</span><span class="scard-lbl">Need Feedback</span></div>
      </div>
    </div>
 
    ${needFeedback.length > 0 ? `
    <div class="panel" style="margin-bottom:18px;border-color:var(--accent-soft)">
      <div class="panel-head" style="background:var(--accent-soft)">
        <h3 style="color:var(--accent)">📋 ${needFeedback.length} completed assignment${needFeedback.length>1?'s':''} waiting for feedback</h3>
        <button class="btn-outline-accent btn-sm" id="goReviewBtn">Review Now →</button>
      </div>
    </div>` : ''}
 
    <div class="two-col" style="margin-bottom:18px">
      <div class="panel">
        <div class="panel-head"><h3>Student Overview</h3></div>
        <div class="panel-body">
          ${allStudents.map(s => {
            const sA = app.assignments.filter(a => a.ownerId === s.id);
            const done = sA.filter(a => a.status==='completed').length;
            const pct = sA.length ? Math.round(done/sA.length*100) : 0;
            return `<div style="display:flex;align-items:center;gap:10px;padding:8px 0;border-bottom:1px solid var(--border)">
              <div class="mini-av">${s.avatar}</div>
              <div style="flex:1;min-width:0">
                <div style="font-size:0.82rem;font-weight:600">${esc(s.name)}</div>
                <div style="font-size:0.7rem;color:var(--text3)">${s.rollNo} · ${sA.length} assignments</div>
              </div>
              <div style="text-align:right">
                <div style="font-size:0.78rem;font-weight:700;color:var(--accent)">${pct}%</div>
                <div style="font-size:0.65rem;color:var(--text3)">done</div>
              </div>
            </div>`;
          }).join('')}
        </div>
      </div>
 
      <div class="panel">
        <div class="panel-head"><h3>Recent Activity</h3></div>
        <div class="panel-body">
          ${app.activities.length === 0
            ? `<div class="empty-sm">No activity yet</div>`
            : app.activities.slice(0, 8).map(a => {
                const t = new Date(a.time).toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit'});
                return `<div class="act-item"><span class="act-dot"></span><span class="act-text">${a.text}</span><span class="act-time">${t}</span></div>`;
              }).join('')
          }
        </div>
      </div>
    </div>
 
    ${overdue.length > 0 ? `
    <div class="panel" style="border-color:var(--red-soft)">
      <div class="panel-head"><h3 style="color:var(--red)">Overdue (${overdue.length})</h3></div>
      <div class="panel-body">
        ${overdue.map(a => {
          const owner = findUserById(a.ownerId);
          return `<div style="display:flex;align-items:center;gap:10px;padding:8px 0;border-bottom:1px solid var(--border)">
            <span style="font-size:0.82rem;font-weight:600;flex:1">${esc(a.title)}</span>
            <span style="font-size:0.72rem;color:var(--text2)">${owner?esc(owner.name):''}</span>
            <span class="schip s-overdue">overdue</span>
          </div>`;
        }).join('')}
      </div>
    </div>` : ''}
  `;
 
  const grbtn = body.querySelector('#goReviewBtn');
  if (grbtn) grbtn.addEventListener('click', () => navigateTo('f-review'));
}
 
function renderFacultyAssign(body) {
  const topBtn = document.getElementById('topbarAction');
  topBtn.style.display = 'inline-flex';
  topBtn.innerHTML = `<svg viewBox="0 0 16 16" fill="none" width="13"><path d="M8 2v12M2 8h12" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg> New Assignment`;
  topBtn.onclick = () => openFacultyAssignModal();

  const allStudents = getAllUsersActive().filter(u => u.role === 'student');
  const myAssigned  = app.assignments.filter(a => a.createdByFacultyId === app.currentUser.id);

  if (allStudents.length === 0) {
    body.innerHTML = `<div class="empty-pg">
      <svg viewBox="0 0 70 70" fill="none" width="64"><circle cx="35" cy="25" r="12" stroke="currentColor" stroke-width="1.5"/><path d="M10 60c0-13.807 11.193-25 25-25s25 11.193 25 25" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>
      <h3>No students yet</h3>
      <p>Students need to sign up before you can assign work</p>
    </div>`;
    return;
  }

  body.innerHTML = `
    <div style="margin-bottom:16px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px">
      <h3 style="font-size:0.9rem;color:var(--text2)">You have created <strong style="color:var(--text1)">${myAssigned.length}</strong> assignment${myAssigned.length!==1?'s':''} for students</h3>
    </div>
    <div style="display:flex;flex-direction:column;gap:12px" id="facultyAssignList">
      ${allStudents.map(s => {
        const sA = myAssigned.filter(a => a.ownerId === s.id);
        return `<div class="panel">
          <div class="panel-head">
            <div style="display:flex;align-items:center;gap:10px">
              <div class="mini-av">${s.avatar}</div>
              <div>
                <div style="font-size:0.88rem;font-weight:600">${esc(s.name)}</div>
                <div style="font-size:0.72rem;color:var(--text3)">${s.rollNo || s.loginId || ''} · ${sA.length} assignment${sA.length!==1?'s':''} assigned</div>
              </div>
            </div>
            <button class="btn-outline-accent btn-sm fa-assign-btn" data-student-id="${s.id}" data-student-name="${esc(s.name)}">+ Assign</button>
          </div>
          ${sA.length > 0 ? `<div class="panel-body" style="padding-top:8px">
            <div style="display:flex;flex-direction:column;gap:6px">
              ${sA.map(a => {
                const sub = getSubject(a.subjectId);
                return `<div style="display:flex;align-items:center;justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--border)">
                  <div>
                    ${sub?`<span style="font-size:0.65rem;font-weight:600;padding:1px 6px;border-radius:99px;background:${sub.color}1A;color:${sub.color};margin-right:6px">${esc(sub.name)}</span>`:''}
                    <span style="font-size:0.82rem;font-weight:500">${esc(a.title)}</span>
                  </div>
                  <div style="display:flex;align-items:center;gap:8px">
                    <span class="schip s-${a.status}" style="font-size:0.68rem">${a.status.replace('-',' ')}</span>
                    <span style="font-size:0.72rem;color:var(--text3)">${fmtDate(a.dueDate)}</span>
                    <button class="fa-del-btn" data-aid="${a.id}" title="Delete assignment" style="background:none;border:none;cursor:pointer;color:var(--text3);display:inline-flex;align-items:center;padding:2px">
                      <svg viewBox="0 0 14 14" fill="none" width="11"><path d="M2 2l10 10M12 2L2 12" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>
                    </button>
                  </div>
                </div>`;
              }).join('')}
            </div>
          </div>` : ''}
        </div>`;
      }).join('')}
    </div>
  `;

  body.querySelectorAll('.fa-assign-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      openFacultyAssignModal(btn.dataset.studentId, btn.dataset.studentName);
    });
  });

  body.querySelectorAll('.fa-del-btn').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      const aid = btn.dataset.aid;
      const asgn = app.assignments.find(x => x.id === aid);
      if (!asgn) return;
      if (!confirm(`Delete "${asgn.title}"?`)) return;
      app.assignments = app.assignments.filter(x => x.id !== aid);
      app.feedback    = app.feedback.filter(f => f.assignmentId !== aid);
      addActivity(`Faculty deleted <strong>${esc(asgn.title)}</strong>`);
      persist();
      navigateTo('f-assign');
      toast('Assignment deleted', 'info');
    });
  });
}

// Student-only: update progress & status (cannot change title/subject/due)
function openStudentProgressModal(id) {
  const a = app.assignments.find(x => x.id === id);
  if (!a) return;
  app.editingAssignId = id;
  app.newSelectedPriority = a.priority || 'medium';
  document.getElementById('assignModalTitle').textContent = 'Update Progress';

  const sel = document.getElementById('aSubject');
  sel.innerHTML = `<option value="">Select subject…</option>` +
    app.subjects.map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join('');

  document.getElementById('aTitle').value = a.title;
  document.getElementById('aTitle').disabled = true;
  sel.value = a.subjectId || '';
  sel.disabled = true;
  document.getElementById('aDue').value = a.dueDate || '';
  document.getElementById('aDue').disabled = true;
  document.getElementById('aStatus').value = a.status;
  document.getElementById('aDesc').value = a.description || '';
  document.getElementById('aDesc').disabled = true;
  document.getElementById('aProgress').value = a.progress || 0;
  document.getElementById('progLbl').textContent = (a.progress || 0) + '%';
  document.querySelectorAll('.prio-opt').forEach(b => { b.classList.toggle('sel', b.dataset.p === app.newSelectedPriority); b.disabled = true; });

  openOverlay('assignModal');
}

// Faculty-specific assign modal (with student selector)
function openFacultyAssignModal(preStudentId = null, preStudentName = null) {
  const allStudents = getAllUsersActive().filter(u => u.role === 'student');
  if (allStudents.length === 0) { toast('No students registered yet', 'error'); return; }

  // Reuse the assign modal but add a student selector before opening
  app.editingAssignId = null;
  app.newSelectedPriority = 'medium';
  document.getElementById('assignModalTitle').textContent = 'Assign Work to Student';

  const sel = document.getElementById('aSubject');
  sel.innerHTML = `<option value="">Select subject…</option>` +
    app.subjects.map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join('');

  document.getElementById('aTitle').value = '';
  document.getElementById('aDue').value = '';
  document.getElementById('aStatus').value = 'pending';
  document.getElementById('aDesc').value = '';
  document.getElementById('aProgress').value = 0;
  document.getElementById('progLbl').textContent = '0%';
  document.querySelectorAll('.prio-opt').forEach(b => b.classList.toggle('sel', b.dataset.p === 'medium'));

  // inject student selector into modal if not already there
  const modalBd = document.querySelector('#assignModalBox .modal-bd');
  let studRow = document.getElementById('facultyStudentRow');
  if (!studRow) {
    studRow = document.createElement('div');
    studRow.className = 'mrow';
    studRow.id = 'facultyStudentRow';
    studRow.innerHTML = `<div class="mfield full">
      <label>Assign To (Student)</label>
      <select id="aStudentTarget">
        <option value="">— Select student —</option>
        ${allStudents.map(s => `<option value="${s.id}">${esc(s.name)} (${s.rollNo || s.loginId || s.id})</option>`).join('')}
      </select>
    </div>`;
    modalBd.insertBefore(studRow, modalBd.firstChild);
  } else {
    // refresh options
    const sel2 = document.getElementById('aStudentTarget');
    sel2.innerHTML = `<option value="">— Select student —</option>` +
      allStudents.map(s => `<option value="${s.id}">${esc(s.name)} (${s.rollNo || s.loginId || s.id})</option>`).join('');
  }

  if (preStudentId) {
    document.getElementById('aStudentTarget').value = preStudentId;
  }

  openOverlay('assignModal');
  setTimeout(() => document.getElementById('aTitle').focus(), 120);
}

function renderFacultyReview(body) {
  const search = document.getElementById('globalSearch')?.value.toLowerCase() || '';
  const tabs = ['all','pending','in-progress','completed','needs-feedback'];
 
  body.innerHTML = `
    <div class="filter-bar">
      <div class="ftabs">
        ${tabs.map(f => `<button class="ftab${app.filterTab===f?' active':''}" data-f="${f}">${f==='needs-feedback'?'Needs Feedback':f==='in-progress'?'In Progress':f.charAt(0).toUpperCase()+f.slice(1)}</button>`).join('')}
      </div>
    </div>
    <div class="review-list" id="reviewList"></div>
  `;
 
  const buildList = () => {
    let fl = app.assignments.filter(a => !search || a.title.toLowerCase().includes(search));
    if (app.filterTab === 'needs-feedback') {
      fl = fl.filter(a => a.status==='completed' && !app.feedback.some(f=>f.assignmentId===a.id));
    } else if (app.filterTab !== 'all') {
      fl = fl.filter(a => a.status === app.filterTab);
    }
 
    const container = body.querySelector('#reviewList');
    if (fl.length === 0) {
      container.innerHTML = `<div class="empty-pg"><h3>Nothing here</h3><p>Try a different filter</p></div>`;
      return;
    }
 
    container.innerHTML = fl.map(a => {
      const owner = findUserById(a.ownerId);
      const sub = getSubject(a.subjectId);
      const fbs = getFeedback(a.id);
      const statusStr = isOverdue(a) ? 'overdue' : a.status;
      return `<div class="review-card">
        <div class="rc-left">
          <div class="rc-title">${esc(a.title)}</div>
          <div class="rc-meta">
            ${sub?`<span class="a-sub-tag" style="background:${sub.color}1A;color:${sub.color};display:inline-flex;align-items:center;gap:4px;font-size:0.7rem;font-weight:600;padding:2px 7px;border-radius:99px"><span style="width:4px;height:4px;border-radius:50%;background:${sub.color}"></span>${esc(sub.name)}</span>`:''}
            <span class="rc-student"><svg viewBox="0 0 14 14" fill="none"><circle cx="7" cy="5" r="2.5" stroke="currentColor" stroke-width="1.2"/><path d="M2 12c0-2.21 2.239-4 5-4s5 1.79 5 4" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/></svg>${owner?esc(owner.name):'Unknown'} (${owner?.rollNo||''})</span>
            <span class="schip s-${statusStr}">${statusStr.replace('-',' ')}</span>
            ${fbs.length>0?`<span class="schip s-reviewed">Feedback ✓</span>`:''}
          </div>
        </div>
        <div class="rc-actions">
          <span style="font-size:0.75rem;color:var(--text3);margin-right:4px">${fmtDate(a.dueDate)}</span>
          <button class="btn-outline-accent btn-sm" data-view-id="${a.id}">View</button>
          <button class="btn-prim btn-sm" data-fb-id="${a.id}">${fbs.length > 0 ? 'Update Feedback' : 'Give Feedback'}</button>
        </div>
      </div>`;
    }).join('');
 
    container.querySelectorAll('[data-view-id]').forEach(btn => {
      btn.addEventListener('click', () => openFacultyDetailModal(btn.dataset.viewId));
    });
    container.querySelectorAll('[data-fb-id]').forEach(btn => {
      btn.addEventListener('click', () => openFeedbackModal(btn.dataset.fbId));
    });
  };
 
  buildList();
  body.querySelectorAll('.ftab').forEach(btn => {
    btn.addEventListener('click', () => {
      app.filterTab = btn.dataset.f;
      body.querySelectorAll('.ftab').forEach(b=>b.classList.toggle('active', b.dataset.f===app.filterTab));
      buildList();
    });
  });
}
 
function renderFacultyStudents(body) {
  const students = getAllUsersActive().filter(u => u.role === 'student');
  body.innerHTML = `
    <div class="student-table">
      <div class="st-table-head">
        <span class="st-th">Student</span>
        <span class="st-th">Roll No.</span>
        <span class="st-th">Assignments</span>
        <span class="st-th">Completed</span>
        <span class="st-th">Feedback</span>
        <span class="st-th">Action</span>
      </div>
      ${students.map(s => {
        const sA  = app.assignments.filter(a => a.ownerId === s.id);
        const done = sA.filter(a => a.status==='completed').length;
        const fbGiven = app.feedback.filter(f => sA.some(a => a.id===f.assignmentId)).length;
        return `<div class="st-row">
          <div class="st-cell"><div class="name-row"><div class="mini-av">${s.avatar}</div>${esc(s.name)}</div></div>
          <div class="st-cell" style="color:var(--text2);font-size:0.78rem">${s.rollNo}</div>
          <div class="st-cell" style="font-weight:600">${sA.length}</div>
          <div class="st-cell"><span class="schip s-completed">${done}</span></div>
          <div class="st-cell"><span class="schip s-reviewed">${fbGiven}</span></div>
          <div class="st-cell">
            <button class="btn-outline-accent btn-sm" data-student="${s.id}">View Work</button>
          </div>
        </div>`;
      }).join('')}
    </div>
  `;
  body.querySelectorAll('[data-student]').forEach(btn => {
    btn.addEventListener('click', () => {
      app.filterTab = 'all';
      navigateTo('f-review');
    });
  });
}
 
function renderFacultyFeedbackPage(body) {
  const myFeedbacks = app.feedback.filter(f => f.facultyId === app.currentUser.id);
  if (myFeedbacks.length === 0) {
    body.innerHTML = `<div class="empty-pg"><h3>No feedback given yet</h3><p>Go to Review Assignments to start</p></div>`;
    return;
  }
 
  body.innerHTML = `<div style="display:flex;flex-direction:column;gap:13px">
    ${myFeedbacks.map(f => {
      const asgn = app.assignments.find(a => a.id === f.assignmentId);
      if (!asgn) return '';
      const owner = findUserById(asgn.ownerId);
      const sub = getSubject(asgn.subjectId);
      const ts = new Date(f.timestamp).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'});
      return `<div class="panel">
        <div class="panel-head">
          <div>
            ${sub?`<div style="display:inline-flex;align-items:center;gap:4px;font-size:0.7rem;font-weight:600;padding:2px 8px;border-radius:99px;background:${sub.color}1A;color:${sub.color};margin-bottom:4px">${esc(sub.name)}</div>`:''}
            <h3>${esc(asgn.title)}</h3>
            <div style="font-size:0.75rem;color:var(--text2);margin-top:2px">→ ${owner?esc(owner.name):''} (${owner?.rollNo||''})</div>
          </div>
          <div style="display:flex;align-items:center;gap:8px">
            ${f.grade?`<span style="background:var(--green-soft);color:var(--green);padding:3px 10px;border-radius:99px;font-size:0.78rem;font-weight:700">${esc(f.grade)}</span>`:''}
            <button class="btn-outline-accent btn-sm" data-edit-fb="${f.id}">Edit</button>
          </div>
        </div>
        <div class="panel-body">
          <p style="font-size:0.85rem;color:var(--text2);line-height:1.65">${esc(f.comment)}</p>
          <div style="margin-top:8px;font-size:0.7rem;color:var(--text3)">${ts}</div>
        </div>
      </div>`;
    }).join('')}
  </div>`;
 
  body.querySelectorAll('[data-edit-fb]').forEach(btn => {
    btn.addEventListener('click', () => {
      const fb = app.feedback.find(f => f.id === btn.dataset.editFb);
      if (fb) openFeedbackModal(fb.assignmentId);
    });
  });
}
 
// =================================
// ADMIN PAGES
// admin can see and do everything - users, all assignments, all feedback, logs
// =================================
 
function renderAdminDashboard(body) {
  const allStudents = getAllUsersActive().filter(u => u.role === 'student');
  const allFaculty  = getAllUsersActive().filter(u => u.role === 'faculty');
  const totalAssigns = app.assignments.length;
  const completedAssigns = app.assignments.filter(a => a.status === 'completed').length;
  const totalFeedbacks = app.feedback.length;
  const overdueCount = app.assignments.filter(a => isOverdue(a)).length;
 
  body.innerHTML = `
    <div class="admin-banner">
      <svg viewBox="0 0 20 20" fill="none" width="16"><path d="M10 2l2.5 5 5.5.8-4 3.9.95 5.5L10 14.5l-4.95 2.7.95-5.5L3 7.8l5.5-.8z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>
      <span>You are logged in as <strong>Admin</strong>. You have full access to all system data.</span>
    </div>
 
    <div class="stats-row">
      <div class="scard c-total">
        <div class="scard-icon"><svg viewBox="0 0 22 22" fill="none"><circle cx="11" cy="8" r="3.5" stroke="currentColor" stroke-width="1.5"/><path d="M4 19c0-3.866 3.134-7 7-7s7 3.134 7 7" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg></div>
        <div><span class="scard-val">${allStudents.length + allFaculty.length}</span><span class="scard-lbl">Total Users</span></div>
      </div>
      <div class="scard c-pend">
        <div class="scard-icon"><svg viewBox="0 0 22 22" fill="none"><path d="M5 3h12a2 2 0 012 2v12a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2z" stroke="currentColor" stroke-width="1.5"/></svg></div>
        <div><span class="scard-val">${totalAssigns}</span><span class="scard-lbl">Assignments</span></div>
      </div>
      <div class="scard c-done">
        <div class="scard-icon"><svg viewBox="0 0 22 22" fill="none"><path d="M3 3h16a1 1 0 011 1v9a1 1 0 01-1 1H6l-4 4V4a1 1 0 011-1z" stroke="currentColor" stroke-width="1.5"/></svg></div>
        <div><span class="scard-val">${totalFeedbacks}</span><span class="scard-lbl">Total Feedback</span></div>
      </div>
      <div class="scard c-red">
        <div class="scard-icon"><svg viewBox="0 0 22 22" fill="none"><circle cx="11" cy="11" r="8" stroke="currentColor" stroke-width="1.5"/><path d="M11 7v5M11 15v.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg></div>
        <div><span class="scard-val">${overdueCount}</span><span class="scard-lbl">Overdue</span></div>
      </div>
    </div>
 
    <div class="two-col" style="margin-bottom:18px">
      <div class="panel">
        <div class="panel-head"><h3>Users Breakdown</h3></div>
        <div class="panel-body">
          <div style="display:flex;gap:16px;margin-bottom:16px">
            <div style="flex:1;text-align:center;background:var(--blue-soft);border-radius:var(--r-sm);padding:12px">
              <div style="font-size:1.5rem;font-weight:700;color:var(--blue)">${allStudents.length}</div>
              <div style="font-size:0.72rem;color:var(--text2)">Students</div>
            </div>
            <div style="flex:1;text-align:center;background:var(--green-soft);border-radius:var(--r-sm);padding:12px">
              <div style="font-size:1.5rem;font-weight:700;color:var(--green)">${allFaculty.length}</div>
              <div style="font-size:0.72rem;color:var(--text2)">Faculty</div>
            </div>
            <div style="flex:1;text-align:center;background:var(--yellow-soft);border-radius:var(--r-sm);padding:12px">
              <div style="font-size:1.5rem;font-weight:700;color:var(--yellow)">1</div>
              <div style="font-size:0.72rem;color:var(--text2)">Admins</div>
            </div>
          </div>
          <button class="btn-outline-accent btn-sm" onclick="navigateTo('a-users')" style="width:100%">Manage Users →</button>
        </div>
      </div>
 
      <div class="panel">
        <div class="panel-head"><h3>Assignment Stats</h3></div>
        <div class="panel-body">
          <div style="margin-bottom:12px">
            <div style="display:flex;justify-content:space-between;font-size:0.78rem;margin-bottom:4px"><span>Completion rate</span><span style="font-weight:700">${totalAssigns ? Math.round(completedAssigns/totalAssigns*100) : 0}%</span></div>
            <div style="height:6px;background:var(--bg4);border-radius:99px;overflow:hidden"><div style="height:100%;background:var(--green);border-radius:99px;width:${totalAssigns ? Math.round(completedAssigns/totalAssigns*100) : 0}%;transition:width 0.7s ease"></div></div>
          </div>
          ${['pending','in-progress','completed'].map(st => {
            const count = app.assignments.filter(a => a.status === st).length;
            return `<div style="display:flex;justify-content:space-between;align-items:center;padding:5px 0;border-bottom:1px solid var(--border);font-size:0.8rem">
              <span class="schip s-${st}">${st.replace('-',' ')}</span>
              <span style="font-weight:600">${count}</span>
            </div>`;
          }).join('')}
          <div style="display:flex;justify-content:space-between;align-items:center;padding:5px 0;font-size:0.8rem">
            <span class="schip s-overdue">overdue</span>
            <span style="font-weight:600">${overdueCount}</span>
          </div>
        </div>
      </div>
    </div>
 
    <div class="panel">
      <div class="panel-head"><h3>Recent Activity</h3></div>
      <div class="panel-body">
        ${app.activities.length === 0
          ? `<div class="empty-sm">No activity yet</div>`
          : app.activities.slice(0,10).map(a => {
              const t = new Date(a.time).toLocaleString('en-IN',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
              return `<div class="act-item"><span class="act-dot"></span><span class="act-text">${a.text}</span><span class="act-time">${t}</span></div>`;
            }).join('')
        }
      </div>
    </div>
  `;
}
 
function renderAdminUsers(body) {
  const allUsers = getAllUsersActive();
  const permaKnown = new Set(loadPermaDeletedKnownUserIds());
  const deletedKnown = loadDeletedKnownUserIds()
    .map(id => KNOWN_USERS.find(u => u.id === id))
    .filter(Boolean)
    .filter(u => !permaKnown.has(u.id))
    .filter(u => u.role !== 'admin');
  const deletedRegBin = loadDeletedUsersBin()
    .map(x => x?.user)
    .filter(Boolean)
    .filter(u => u.role !== 'admin');
  body.innerHTML = `
    <div class="admin-banner">
      <svg viewBox="0 0 20 20" fill="none" width="15"><circle cx="10" cy="10" r="8" stroke="currentColor" stroke-width="1.5"/><path d="M10 7v4M10 13v.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>
      <span>Admin view — you can see all users. In a real system, you would be able to add/remove/edit users here.</span>
    </div>
    ${(deletedKnown.length + deletedRegBin.length) > 0 ? `
      <div class="panel" style="margin-bottom:16px">
        <div class="panel-head">
          <h3>Deleted Users (Undo)</h3>
          <span class="badge">${deletedKnown.length + deletedRegBin.length}</span>
        </div>
        <div class="panel-body">
          <div style="display:flex;flex-direction:column;gap:10px">
            ${[...deletedKnown, ...deletedRegBin].map(u => {
              const extra = u.role === 'student' ? (u.rollNo || u.loginId || '—') : (u.facultyId || u.loginId || '—');
              return `<div style="display:flex;align-items:center;gap:10px;justify-content:space-between;flex-wrap:wrap">
                <div style="display:flex;align-items:center;gap:10px;min-width:220px">
                  <div class="mini-av">${esc(u.avatar || initials(u.name || 'U'))}</div>
                  <div style="min-width:0">
                    <div style="font-size:0.82rem;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(u.name || 'User')}</div>
                    <div style="font-size:0.72rem;color:var(--text3)">${esc(u.role)} · ${esc(extra)}</div>
                  </div>
                </div>
                <div style="display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end">
                  <button class="btn-outline-accent btn-sm" onclick="adminRestoreUser('${u.id}')">Restore</button>
                  <button class="btn-red btn-sm" onclick="adminPermanentDeleteUser('${u.id}')">Delete Permanently</button>
                </div>
              </div>`;
            }).join('')}
          </div>
        </div>
      </div>
    ` : ''}
    <div class="admin-table">
      <div class="admin-table-head">
        <span class="admin-th">Name</span>
        <span class="admin-th">Email</span>
        <span class="admin-th">Role</span>
        <span class="admin-th">Dept / Roll No.</span>
        <span class="admin-th">Actions</span>
      </div>
      ${allUsers.map(u => {
        const extraInfo = u.role === 'student' ? (u.rollNo || '—') : (u.dept || '—');
        const assigns = app.assignments.filter(a => a.ownerId === u.id);
        return `<div class="admin-table-row">
          <div style="display:flex;align-items:center;gap:9px;font-size:0.82rem;font-weight:600">
            <div class="mini-av">${u.avatar}</div>
            ${esc(u.name)}
          </div>
          <div style="font-size:0.78rem;color:var(--text2)">${esc(u.email)}</div>
          <div><span class="role-badge r-${u.role}">${u.role}</span></div>
          <div style="font-size:0.78rem;color:var(--text2)">${esc(extraInfo)}</div>
          <div class="admin-actions">
            ${u.role === 'student' ? `<button class="btn-outline-accent btn-sm" onclick="adminViewStudentWork('${u.id}')">View Work (${assigns.length})</button>` : ''}
            ${u.role === 'faculty' ? `<button class="btn-outline-accent btn-sm" onclick="adminViewFacultyFeedback('${u.id}')">Feedback (${app.feedback.filter(f=>f.facultyId===u.id).length})</button>` : ''}
            ${u.role === 'admin'
              ? `<span style="font-size:0.72rem;color:var(--text3)">— Admin —</span>`
              : `<button class="btn-red btn-sm" onclick="adminDeleteUser('${u.id}')">Delete</button>`
            }
          </div>
        </div>`;
      }).join('')}
    </div>
  `;
}
 
// helper funcs for admin user management (very basic for now)
function adminViewStudentWork(studentId) {
  app.filterTab = 'all';
  navigateTo('a-assignments');
  // highlight this student's assignments
  // TODO: would be nice to filter by student here
  toast('Showing all assignments (filter by student coming soon)', 'info');
}
 
function adminViewFacultyFeedback(facultyId) {
  navigateTo('a-feedback');
}

function adminDeleteUser(userId) {
  const u = findUserById(userId);
  if (!u) { toast('User not found', 'error'); return; }
  if (u.role === 'admin') { toast('Admin cannot be deleted', 'error'); return; }

  const label = u.role === 'student' ? (u.rollNo || u.loginId || u.id) : (u.facultyId || u.loginId || u.id);
  if (!confirm(`Delete ${u.role} "${u.name}" (${label})?\n\nThis will also delete their assignments and feedback.`)) return;

  const ok = deleteUserById(userId);
  if (!ok) { toast('Unable to delete user', 'error'); return; }
  addActivity(`Deleted user <strong>${esc(u.name)}</strong>`);
  toast('User deleted', 'success');
  navigateTo('a-users');
}

function adminRestoreUser(userId) {
  const ok = restoreUserById(userId);
  if (!ok) { toast('Unable to restore user', 'error'); return; }
  addActivity(`Restored user <strong>${esc(userId)}</strong>`);
  toast('User restored', 'success');
  navigateTo('a-users');
}

function adminPermanentDeleteUser(userId) {
  if (!confirm('Delete permanently?\n\nThis cannot be undone.')) return;
  const ok = permanentlyDeleteUser(userId);
  if (!ok) { toast('Unable to delete permanently', 'error'); return; }
  addActivity(`Permanently deleted user <strong>${esc(userId)}</strong>`);
  toast('Deleted permanently', 'info');
  navigateTo('a-users');
}
 
function renderAdminAssignments(body) {
  const search = document.getElementById('globalSearch')?.value.toLowerCase() || '';
  let list = app.assignments.filter(a => !search || a.title.toLowerCase().includes(search));
 
  // sort by due date by default
  list.sort((a,b) => (a.dueDate||'').localeCompare(b.dueDate||''));
 
  body.innerHTML = `
    <div class="admin-banner">
      <svg viewBox="0 0 20 20" fill="none" width="15"><path d="M5 3h10a2 2 0 012 2v12a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2z" stroke="currentColor" stroke-width="1.5"/><path d="M7 8h6M7 11h6M7 14h4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>
      <span>Viewing all assignments from all students (${list.length} total)</span>
    </div>
    <div class="review-list">
      ${list.length === 0 ? `<div class="empty-pg"><h3>No assignments found</h3></div>` :
        list.map(a => {
          const owner = findUserById(a.ownerId);
          const sub = getSubject(a.subjectId);
          const fbs = getFeedback(a.id);
          const statusStr = isOverdue(a) ? 'overdue' : a.status;
          return `<div class="review-card">
            <div class="rc-left">
              <div class="rc-title">${esc(a.title)}</div>
              <div class="rc-meta">
                ${sub?`<span style="background:${sub.color}1A;color:${sub.color};font-size:0.7rem;font-weight:600;padding:2px 7px;border-radius:99px">${esc(sub.name)}</span>`:''}
                <span class="rc-student">
                  <svg viewBox="0 0 14 14" fill="none"><circle cx="7" cy="5" r="2.5" stroke="currentColor" stroke-width="1.2"/><path d="M2 12c0-2.21 2.239-4 5-4s5 1.79 5 4" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/></svg>
                  ${owner ? esc(owner.name) + ' (' + owner.rollNo + ')' : 'Unknown'}
                </span>
                <span class="schip s-${statusStr}">${statusStr.replace('-',' ')}</span>
                <span class="ppill p-${a.priority}">${a.priority}</span>
                ${fbs.length>0?`<span class="schip s-reviewed">Feedback ✓</span>`:''}
              </div>
            </div>
            <div class="rc-actions">
              <span style="font-size:0.75rem;color:var(--text3);margin-right:4px">${fmtDate(a.dueDate)}</span>
              <button class="btn-outline-accent btn-sm" data-view-id="${a.id}">View</button>
            </div>
          </div>`;
        }).join('')
      }
    </div>
  `;
 
  body.querySelectorAll('[data-view-id]').forEach(btn => {
    btn.addEventListener('click', () => openFacultyDetailModal(btn.dataset.viewId));
  });
}
 
function renderAdminFeedback(body) {
  const allFeedback = app.feedback;
 
  body.innerHTML = `
    <div class="admin-banner">
      <svg viewBox="0 0 20 20" fill="none" width="15"><path d="M3 3h14a1 1 0 011 1v9a1 1 0 01-1 1H5l-3 3V4a1 1 0 011-1z" stroke="currentColor" stroke-width="1.5"/></svg>
      <span>All feedback in the system (${allFeedback.length} entries)</span>
    </div>
    ${allFeedback.length === 0 ? `<div class="empty-pg"><h3>No feedback yet</h3></div>` :
      `<div style="display:flex;flex-direction:column;gap:12px">
        ${allFeedback.map(f => {
          const asgn = app.assignments.find(a => a.id === f.assignmentId);
          if (!asgn) return '';
          const faculty = findUserById(f.facultyId);
          const student = findUserById(asgn.ownerId);
          const sub = getSubject(asgn.subjectId);
          const ts = new Date(f.timestamp).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'});
          return `<div class="panel">
            <div class="panel-head">
              <div>
                ${sub?`<div style="display:inline-flex;align-items:center;gap:4px;font-size:0.7rem;font-weight:600;padding:2px 8px;border-radius:99px;background:${sub.color}1A;color:${sub.color};margin-bottom:4px">${esc(sub.name)}</div>`:''}
                <h3>${esc(asgn.title)}</h3>
                <div style="font-size:0.73rem;color:var(--text3);margin-top:3px">
                  Student: ${student?esc(student.name):asgn.ownerId} · Faculty: ${faculty?esc(faculty.name):f.facultyId}
                </div>
              </div>
              <div style="display:flex;align-items:center;gap:6px">
                ${f.grade?`<span style="background:var(--green-soft);color:var(--green);padding:3px 10px;border-radius:99px;font-size:0.78rem;font-weight:700">${esc(f.grade)}</span>`:''}
                ${f.statusUpdate?`<span class="schip s-${f.statusUpdate}">${f.statusUpdate.replace('-',' ')}</span>`:''}
              </div>
            </div>
            <div class="panel-body">
              <p style="font-size:0.84rem;color:var(--text2);line-height:1.65">${esc(f.comment)}</p>
              <div style="font-size:0.7rem;color:var(--text3);margin-top:8px">${ts}</div>
            </div>
          </div>`;
        }).join('')}
      </div>`
    }
  `;
}
 
function renderAdminLogs(body) {
  body.innerHTML = `
    <div class="admin-banner">
      <svg viewBox="0 0 20 20" fill="none" width="15"><path d="M3 6h14M3 10h10M3 14h7" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>
      <span>System activity log — showing all recent actions</span>
    </div>
    <div class="panel">
      <div class="panel-head">
        <h3>Activity Log</h3>
        <span class="badge">${app.activities.length} entries</span>
      </div>
      <div class="panel-body">
        ${app.activities.length === 0
          ? `<div class="empty-sm">No activity logged yet</div>`
          : app.activities.map((a, i) => {
              const ts = new Date(a.time).toLocaleString('en-IN',{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'});
              return `<div class="log-item">
                <div class="log-icon">
                  <svg viewBox="0 0 14 14" fill="none" width="11"><circle cx="7" cy="7" r="5" stroke="currentColor" stroke-width="1.2"/><path d="M7 5v3M7 9.5v.5" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>
                </div>
                <div class="log-text">${a.text}</div>
                <div class="log-time">${ts}</div>
              </div>`;
            }).join('')
        }
      </div>
    </div>
 
    <div class="panel" style="margin-top:16px">
      <div class="panel-head">
        <h3>System Info</h3>
      </div>
      <div class="panel-body">
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
          <div style="background:var(--bg3);border-radius:var(--r-sm);padding:12px">
            <div style="font-size:0.68rem;color:var(--text3);text-transform:uppercase;letter-spacing:0.5px;margin-bottom:4px">Total Assignments</div>
            <div style="font-size:1.3rem;font-weight:700">${app.assignments.length}</div>
          </div>
          <div style="background:var(--bg3);border-radius:var(--r-sm);padding:12px">
            <div style="font-size:0.68rem;color:var(--text3);text-transform:uppercase;letter-spacing:0.5px;margin-bottom:4px">Total Subjects</div>
            <div style="font-size:1.3rem;font-weight:700">${app.subjects.length}</div>
          </div>
          <div style="background:var(--bg3);border-radius:var(--r-sm);padding:12px">
            <div style="font-size:0.68rem;color:var(--text3);text-transform:uppercase;letter-spacing:0.5px;margin-bottom:4px">Total Feedback</div>
            <div style="font-size:1.3rem;font-weight:700">${app.feedback.length}</div>
          </div>
          <div style="background:var(--bg3);border-radius:var(--r-sm);padding:12px">
            <div style="font-size:0.68rem;color:var(--text3);text-transform:uppercase;letter-spacing:0.5px;margin-bottom:4px">Log Entries</div>
            <div style="font-size:1.3rem;font-weight:700">${app.activities.length}</div>
          </div>
        </div>
      </div>
    </div>
  `;
}
 
// =================================
// ASSIGNMENT MODAL (students only)
// =================================
function openAssignModal(id = null) {
  app.editingAssignId = id;
  app.newSelectedPriority = 'medium';
  document.getElementById('assignModalTitle').textContent = id ? 'Edit Assignment' : 'New Assignment';
 
  const sel = document.getElementById('aSubject');
  sel.innerHTML = `<option value="">Select subject…</option>` +
    app.subjects.map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join('');
 
  if (id) {
    const a = app.assignments.find(x => x.id === id);
    if (a) {
      document.getElementById('aTitle').value = a.title;
      sel.value = a.subjectId || '';
      document.getElementById('aDue').value = a.dueDate || '';
      document.getElementById('aStatus').value = a.status;
      document.getElementById('aDesc').value = a.description || '';
      document.getElementById('aProgress').value = a.progress || 0;
      document.getElementById('progLbl').textContent = (a.progress||0) + '%';
      app.newSelectedPriority = a.priority || 'medium';
    }
  } else {
    document.getElementById('aTitle').value = '';
    sel.value = '';
    document.getElementById('aDue').value = '';
    document.getElementById('aStatus').value = 'pending';
    document.getElementById('aDesc').value = '';
    document.getElementById('aProgress').value = 0;
    document.getElementById('progLbl').textContent = '0%';
  }
 
  document.querySelectorAll('.prio-opt').forEach(b => b.classList.toggle('sel', b.dataset.p === app.newSelectedPriority));
  openOverlay('assignModal');
  setTimeout(() => document.getElementById('aTitle').focus(), 120);
}
 
document.getElementById('saveAssign').addEventListener('click', () => {
  const title = document.getElementById('aTitle').value.trim();
  if (!title) { toast('Please enter a title', 'error'); return; }

  const role = app.currentUser?.role;

  // Determine ownerId - faculty must pick a student target
  let ownerId = app.currentUser.id;
  if (role === 'faculty' && !app.editingAssignId) {
    const studentSel = document.getElementById('aStudentTarget');
    if (!studentSel || !studentSel.value) { toast('Please select a student', 'error'); return; }
    ownerId = studentSel.value;
  }

  const data = {
    title,
    subjectId: document.getElementById('aSubject').value,
    priority: app.newSelectedPriority,
    dueDate: document.getElementById('aDue').value,
    status: document.getElementById('aStatus').value,
    description: document.getElementById('aDesc').value.trim(),
    progress: parseInt(document.getElementById('aProgress').value),
    ownerId,
  };
 
  if (app.editingAssignId) {
    const idx = app.assignments.findIndex(a => a.id === app.editingAssignId);
    if (idx !== -1) {
      app.assignments[idx] = { ...app.assignments[idx], ...data };
      addActivity(`Updated <strong>${esc(title)}</strong>`);
      toast('Updated!', 'success');
    }
  } else {
    const newAssign = {
      id: uid(),
      createdAt: new Date().toISOString(),
      ...data,
    };
    if (role === 'faculty') newAssign.createdByFacultyId = app.currentUser.id;
    app.assignments.push(newAssign);
    addActivity(`${role === 'faculty' ? 'Faculty assigned' : 'Added'} <strong>${esc(title)}</strong>`);
    toast('Assignment added!', 'success');
  }
 
  persist();
  closeOverlay('assignModal');
  // remove student selector row so it doesn't bleed into student's own modal view
  const studRow = document.getElementById('facultyStudentRow');
  if (studRow) studRow.remove();
  // re-enable all fields (may have been disabled for student progress modal)
  ['aTitle','aSubject','aDue','aDesc'].forEach(fid => { const el = document.getElementById(fid); if (el) el.disabled = false; });
  document.querySelectorAll('.prio-opt').forEach(b => b.disabled = false);
  navigateTo(app.currentPage);
});
 
document.getElementById('prioRow').addEventListener('click', e => {
  const btn = e.target.closest('.prio-opt');
  if (!btn) return;
  app.newSelectedPriority = btn.dataset.p;
  document.querySelectorAll('.prio-opt').forEach(b => b.classList.toggle('sel', b.dataset.p === app.newSelectedPriority));
});
 
document.getElementById('aProgress').addEventListener('input', e => {
  document.getElementById('progLbl').textContent = e.target.value + '%';
});
 
// =================================
// SUBJECT MODAL
// =================================
function openSubjectModal() {
  app.newSelectedColor = '#7C6EFA';
  document.getElementById('sName').value = '';
  document.querySelectorAll('.cswatch').forEach(s => s.classList.toggle('sel', s.dataset.c === app.newSelectedColor));
  openOverlay('subjectModal');
  setTimeout(() => document.getElementById('sName').focus(), 120);
}
 
document.getElementById('saveSubject').addEventListener('click', () => {
  const name = document.getElementById('sName').value.trim();
  if (!name) { toast('Please enter a subject name', 'error'); return; }
  if (app.subjects.some(s => s.name.toLowerCase() === name.toLowerCase())) { toast('Subject already exists', 'error'); return; }
 
  app.subjects.push({ id: uid(), name, color: app.newSelectedColor });
  persist();
  toast('Subject added!', 'success');
  closeOverlay('subjectModal');
  navigateTo(app.currentPage);
});
 
document.getElementById('colorRow').addEventListener('click', e => {
  const sw = e.target.closest('.cswatch');
  if (!sw) return;
  app.newSelectedColor = sw.dataset.c;
  document.querySelectorAll('.cswatch').forEach(s => s.classList.toggle('sel', s.dataset.c === app.newSelectedColor));
});
 
// =================================
// DETAIL MODAL (student view)
// =================================
function openDetailModal(id) {
  const a = app.assignments.find(x => x.id === id);
  if (!a) return;
 
  const sub = getSubject(a.subjectId);
  const subHtml = sub ? `<span class="sub-tag-sm" style="background:${sub.color}1A;color:${sub.color}">${esc(sub.name)}</span>` : '';
  document.getElementById('detSubTag').innerHTML = subHtml;
  document.getElementById('detTitle').textContent = a.title;
 
  const statusStr = isOverdue(a) ? 'overdue' : a.status;
  document.getElementById('detMetaRow').innerHTML = `
    <div class="det-meta-item"><span class="det-meta-label">Due</span><span class="det-meta-val">${fmtDate(a.dueDate)}</span></div>
    <div class="det-meta-item"><span class="det-meta-label">Priority</span><span class="ppill p-${a.priority}" style="margin-top:2px">${a.priority}</span></div>
    <div class="det-meta-item"><span class="det-meta-label">Status</span><span class="schip s-${statusStr}" style="margin-top:2px">${statusStr.replace('-',' ')}</span></div>
  `;
 
  document.getElementById('detProgPct').textContent = (a.progress||0) + '%';
  document.getElementById('detProgFill').style.width = (a.progress||0) + '%';
  document.getElementById('detDesc').textContent = a.description || 'No notes added.';
 
  const fbs = getFeedback(a.id);
  const fbSec = document.getElementById('feedbackSection');
  if (fbs.length > 0) {
    fbSec.style.display = 'block';
    document.getElementById('fbCard').innerHTML = fbs.map(f => {
      const fac = findUserById(f.facultyId);
      return `<div>
        <div class="fb-grade-row">${f.grade?`<span class="fb-grade">${esc(f.grade)}</span>`:'<span></span>'}<span class="fb-faculty">${fac?esc(fac.name):'Faculty'}</span></div>
        <p class="fb-comment-text">${esc(f.comment)}</p>
      </div>`;
    }).join('');
  } else {
    fbSec.style.display = 'none';
  }
 
  // Students can update progress on their assignments but cannot delete them
  // Faculty/admin assigned assignments: student is the owner (ownerId = student.id)
  const role = app.currentUser.role;
  const isOwner = a.ownerId === app.currentUser.id;
  const canDelete = isOwner && role !== 'student'; // students cannot delete
  const canEdit   = isOwner; // students can update progress via edit
  document.getElementById('detDelete').style.display = canDelete ? 'inline-flex' : 'none';
  document.getElementById('detEdit').style.display = canEdit ? 'inline-flex' : 'none';
  document.getElementById('detEdit').textContent = role === 'student' ? 'Update Progress' : 'Edit';
 
  document.getElementById('detDelete').onclick = () => {
    if (!confirm('Delete this assignment?')) return;
    app.assignments = app.assignments.filter(x => x.id !== id);
    app.feedback = app.feedback.filter(f => f.assignmentId !== id);
    addActivity(`Deleted <strong>${esc(a.title)}</strong>`);
    persist();
    closeOverlay('detailModal');
    navigateTo(app.currentPage);
    toast('Deleted', 'info');
  };
 
  document.getElementById('detEdit').onclick = () => {
    closeOverlay('detailModal');
    if (app.currentUser.role === 'student') {
      openStudentProgressModal(id);
    } else {
      openAssignModal(id);
    }
  };
 
  openOverlay('detailModal');
}
 
// =================================
// FACULTY DETAIL VIEW (read-only)
// =================================
function openFacultyDetailModal(id) {
  const a = app.assignments.find(x => x.id === id);
  if (!a) return;
 
  const sub = getSubject(a.subjectId);
  const owner = findUserById(a.ownerId);
  document.getElementById('detSubTag').innerHTML = sub
    ? `<span class="sub-tag-sm" style="background:${sub.color}1A;color:${sub.color}">${esc(sub.name)}</span>` : '';
  document.getElementById('detTitle').textContent = a.title;
 
  const statusStr = isOverdue(a) ? 'overdue' : a.status;
  document.getElementById('detMetaRow').innerHTML = `
    <div class="det-meta-item"><span class="det-meta-label">Student</span><span class="det-meta-val">${owner?esc(owner.name):'?'}</span></div>
    <div class="det-meta-item"><span class="det-meta-label">Due</span><span class="det-meta-val">${fmtDate(a.dueDate)}</span></div>
    <div class="det-meta-item"><span class="det-meta-label">Priority</span><span class="ppill p-${a.priority}" style="margin-top:2px">${a.priority}</span></div>
    <div class="det-meta-item"><span class="det-meta-label">Status</span><span class="schip s-${statusStr}" style="margin-top:2px">${statusStr.replace('-',' ')}</span></div>
  `;
 
  document.getElementById('detProgPct').textContent = (a.progress||0) + '%';
  document.getElementById('detProgFill').style.width = (a.progress||0) + '%';
  document.getElementById('detDesc').textContent = a.description || 'No description.';
 
  const fbs = getFeedback(a.id);
  const fbSec = document.getElementById('feedbackSection');
  if (fbs.length > 0) {
    fbSec.style.display = 'block';
    document.getElementById('fbCard').innerHTML = fbs.map(f => {
      const fac = findUserById(f.facultyId);
      return `<div>
        <div class="fb-grade-row">${f.grade?`<span class="fb-grade">${esc(f.grade)}</span>`:'<span></span>'}<span class="fb-faculty">${fac?esc(fac.name):'Faculty'}</span></div>
        <p class="fb-comment-text">${esc(f.comment)}</p>
      </div>`;
    }).join('');
  } else {
    fbSec.style.display = 'none';
  }
 
  // faculty and admin can't delete/edit student assignments
  document.getElementById('detDelete').style.display = 'none';
  document.getElementById('detEdit').style.display = 'none';
 
  openOverlay('detailModal');
}
 
// =================================
// FEEDBACK MODAL (faculty only)
// =================================
function openFeedbackModal(assignId) {
  app.feedbackTargetId = assignId;
  const a = app.assignments.find(x => x.id === assignId);
  if (!a) return;
 
  const sub = getSubject(a.subjectId);
  const owner = findUserById(a.ownerId);
  document.getElementById('fbAssignPreview').innerHTML = `
    <div class="fap-title">${esc(a.title)}</div>
    <div class="fap-meta">${sub ? esc(sub.name) + ' · ' : ''}${owner ? esc(owner.name) : ''}</div>
  `;
 
  const existing = app.feedback.find(f => f.assignmentId === assignId && f.facultyId === app.currentUser.id);
  document.getElementById('fbGrade').value = existing?.grade || '';
  document.getElementById('fbComment').value = existing?.comment || '';
  document.getElementById('fbStatus').value = existing?.statusUpdate || '';
 
  openOverlay('feedbackModal');
  setTimeout(() => document.getElementById('fbComment').focus(), 120);
}
 
document.getElementById('saveFeedback').addEventListener('click', () => {
  const comment = document.getElementById('fbComment').value.trim();
  if (!comment) { toast('Please write a comment', 'error'); return; }
 
  const assignId = app.feedbackTargetId;
  const grade = document.getElementById('fbGrade').value.trim();
  const statusUpdate = document.getElementById('fbStatus').value;
  const asgn = app.assignments.find(a => a.id === assignId);
 
  const existing = app.feedback.find(f => f.assignmentId === assignId && f.facultyId === app.currentUser.id);
  if (existing) {
    existing.comment = comment;
    existing.grade = grade;
    existing.statusUpdate = statusUpdate;
    existing.timestamp = new Date().toISOString();
    existing.seenByStudent = false;
    toast('Feedback updated', 'success');
  } else {
    app.feedback.push({
      id: uid(),
      assignmentId: assignId,
      facultyId: app.currentUser.id,
      comment, grade, statusUpdate,
      timestamp: new Date().toISOString(),
      seenByStudent: false,
    });
    toast('Feedback submitted!', 'success');
  }
 
  if (statusUpdate && asgn) asgn.facultyStatus = statusUpdate;
  if (asgn) addActivity(`Feedback given on <strong>${esc(asgn.title)}</strong>`);
  persist();
  closeOverlay('feedbackModal');
  navigateTo(app.currentPage);
});
 
// =================================
// OVERLAY HELPERS
// =================================
function openOverlay(id) {
  const el = document.getElementById(id);
  if (!el) return;
  el.classList.add('open');
  // force show (helps in case CSS doesn't apply)
  el.style.display = 'flex';
}
function closeOverlay(id) {
  const el = document.getElementById(id);
  if (!el) return;
  el.classList.remove('open');
  // force hide (so Cancel/X always works)
  el.style.display = 'none';
}
 
// Close overlays (event delegation; robust for SVG click targets)
function findDataCloseEl(start) {
  let el = start;
  while (el && el !== document && el !== document.documentElement) {
    if (el.dataset && el.dataset.close) return el;
    el = el.parentNode;
  }
  return null;
}

// use capture to ensure we catch clicks reliably
document.addEventListener('click', (e) => {
  const btn = findDataCloseEl(e.target);
  if (!btn) return;
  e.preventDefault();
  e.stopPropagation();
  const target = btn.dataset.close;
  if (target) closeOverlay(target);
}, true);
 
document.querySelectorAll('.overlay').forEach(overlay => {
  overlay.addEventListener('click', e => {
    if (e.target === overlay) closeOverlay(overlay.id);
  });
});
 
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    document.querySelectorAll('.overlay.open').forEach(o => closeOverlay(o.id));
  }
  // shortcut to add assignment (ctrl/cmd + n) — faculty only
  if ((e.ctrlKey||e.metaKey) && e.key === 'n' && app.currentUser?.role === 'faculty') {
    e.preventDefault();
    openFacultyAssignModal();
  }
});
 
on($id('globalSearch'), 'input', () => {
  if (app.currentPage === 's-assignments') navigateTo('s-assignments');
  if (app.currentPage === 'f-review')      navigateTo('f-review');
  if (app.currentPage === 'a-assignments') navigateTo('a-assignments');
});
 
// =================================
// SEED DATA
// =================================
function seedDataIfEmpty() {
  // No pre-seeded data — fresh start for all users
  // Subjects, assignments, and feedback are created by users themselves
  if (app.subjects.length === 0 && app.assignments.length === 0) {
    app.activities = [
      { text: 'Welcome to <strong>AssignLine</strong> — get started by signing up', time: new Date().toISOString() },
    ];
    persist();
  }
}
 
// =================================
// INIT
// =================================
(function init() {
  const savedTheme = localStorage.getItem('af_theme') || 'dark';
  setTheme(savedTheme);
  hydrate();
  setAuthMode('signup');
 
  const page = getPageType();
  const hasSession = tryRestoreSession();

  if (page === 'home') return;

  if (page === 'admin-login') {
    if (hasSession && app.currentUser?.role === 'admin') {
      redirectTo('admin.html');
      return;
    }
    // stay on page, wait for admin login
    return;
  }

  if (page === 'login') {
    if (hasSession) {
      redirectTo(roleToPage(app.currentUser.role));
      return;
    }
    const login = $id('loginScreen');
    const shell = $id('appShell');
    if (login) login.style.display = 'flex';
    if (shell) shell.style.display = 'none';
    return;
  }

  // role pages
  const requiredRole = page; // 'student' | 'faculty' | 'admin'
  if (!hasSession) {
    redirectTo('login.html');
    return;
  }
  if (requiredRole && app.currentUser?.role && app.currentUser.role !== requiredRole) {
    redirectTo(roleToPage(app.currentUser.role));
    return;
  }
  launchApp();
})();