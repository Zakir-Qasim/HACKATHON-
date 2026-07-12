/**
 * MaintainIQ Main Application Logic
 * Implements views routing, state management, event listeners, QR code rendering, and business rules validation.
 */

// App State
const AppState = {
    currentRole: 'admin', // admin, technician, public
    currentView: 'dashboard', // dashboard, assets, issues, config, public-asset, my-tasks
    activeAssetId: null, // used for public page and asset details modal
    activeIssueId: null, // used for technician action
    theme: 'light',
    
    // AI Triage Temp Storage (for evaluating if user edited AI suggestions)
    lastAiSuggestion: null,
    aiFieldsModified: {
        title: false,
        category: false,
        priority: false
    }
};

// DOM Elements cache
const DOM = {
    // Nav elements
    navDashboard: document.getElementById('nav-dashboard'),
    navAssets: document.getElementById('nav-assets'),
    navIssues: document.getElementById('nav-issues'),
    navConfig: document.getElementById('nav-config'),
    navMyTasks: document.getElementById('nav-my-tasks'), // NEW Element Cache
    btnLogout: document.getElementById('btn-logout'),    // NEW Element Cache
    
    // Content Views
    viewDashboard: document.getElementById('view-dashboard'),
    viewAssets: document.getElementById('view-assets'),
    viewIssues: document.getElementById('view-issues'),
    viewConfig: document.getElementById('view-config'),
    viewPublicAsset: document.getElementById('view-public-asset'),
    viewMyTasks: document.getElementById('view-my-tasks') || document.createElement('div'), // Graceful fallback
    
    // Header controls
    roleSelect: document.getElementById('role-select'),
    themeToggle: document.getElementById('theme-toggle'),
    headerTitle: document.getElementById('header-title'),
    userDisplayName: document.getElementById('user-display-name'), // NEW Element Cache
    userAvatar: document.getElementById('user-avatar'),             // NEW Element Cache
    
    // Dashboard Stats
    statTotalAssets: document.getElementById('stat-total-assets'),
    statActiveIssues: document.getElementById('stat-active-issues'),
    statUnderMaint: document.getElementById('stat-under-maint'),
    statOutOfService: document.getElementById('stat-out-of-service'),
    
    // Modals
    modalAsset: document.getElementById('modal-asset'),
    modalIssue: document.getElementById('modal-issue'),
    modalMaintenance: document.getElementById('modal-maintenance'),
    modalAssetDetails: document.getElementById('modal-asset-details'),
    
    // Forms
    formAsset: document.getElementById('form-asset'),
    formIssue: document.getElementById('form-issue'),
    formMaintenance: document.getElementById('form-maintenance'),
    formConfig: document.getElementById('form-config')
};

// Initialize App
document.addEventListener('DOMContentLoaded', async () => {
    // 1. Initialize DBAdapter
    DBAdapter.init();

    // 2. Load Theme Preference
    const savedTheme = localStorage.getItem('maintainiq_theme') || 'light';
    setTheme(savedTheme);

    // 3. Setup Listeners
    setupEventListeners();

    // 4. Load Firebase Config GUI inputs
    loadFirebaseConfigInputs();

    // 5. Check URL for Public Portal parameter
    const urlParams = new URLSearchParams(window.location.search);
    const assetId = urlParams.get('assetId');

    if (assetId) {
        // Public portal mode: bypass auth checks
        AppState.currentRole = 'public';
        AppState.activeAssetId = assetId;
        applyRoleBasedUI('public');
        switchView('public-asset');
    } else {
        // Internal portal mode: enforce auth validation
        if (DBAdapter.isFirebase) {
            DBAdapter.auth.onAuthStateChanged(async (user) => {
                if (user) {
                    try {
                        const userDoc = await DBAdapter.db.collection('users').doc(user.uid).get();
                        let role = 'admin';
                        if (userDoc.exists) {
                            role = userDoc.data().role || 'admin';
                        }
                        AppState.currentRole = role;
                        localStorage.setItem('maintainiq_active_role_override', role);
                        applyRoleBasedUI(role);
                        
                        // Default home routing
                        if (AppState.currentView === 'public-asset') {
                            switchView('dashboard');
                        } else {
                            switchView(AppState.currentView);
                        }
                    } catch (err) {
                        console.error("Firestore user fetch failed, fallback to local storage role:", err);
                        const role = localStorage.getItem('maintainiq_active_role_override') || 'admin';
                        AppState.currentRole = role;
                        applyRoleBasedUI(role);
                        switchView('dashboard');
                    }
                } else {
                    // Not authenticated in Firebase, redirect to login.html
                    window.location.href = 'login.html';
                }
            });
        } else {
            // Mock Mode auth validation
            const mockUserStr = localStorage.getItem('maintainiq_mock_current_user');
            if (mockUserStr) {
                try {
                    const mockUser = JSON.parse(mockUserStr);
                    AppState.currentRole = mockUser.role || 'admin';
                    localStorage.setItem('maintainiq_active_role_override', AppState.currentRole);
                    applyRoleBasedUI(AppState.currentRole);
                    switchView('dashboard');
                } catch(e) {
                    window.location.href = 'login.html';
                }
            } else {
                // No mock user signed in, redirect to login.html
                window.location.href = 'login.html';
            }
        }
    }
});

// Setup Listeners
function setupEventListeners() {
    // Navigation Taps
    DOM.navDashboard.addEventListener('click', () => switchView('dashboard'));
    DOM.navAssets.addEventListener('click', () => switchView('assets'));
    DOM.navIssues.addEventListener('click', () => switchView('issues'));
    if (DOM.navConfig) DOM.navConfig.addEventListener('click', () => switchView('config'));
    if (DOM.navMyTasks) DOM.navMyTasks.addEventListener('click', () => switchView('my-tasks'));

    // Logout Handler Trigger
    if (DOM.btnLogout) {
        DOM.btnLogout.addEventListener('click', async () => {
            if (confirm("Are you sure you want to log out from MaintainIQ?")) {
                if (DBAdapter.isFirebase) {
                    try {
                        await DBAdapter.auth.signOut();
                    } catch (e) {
                        console.error("Firebase auth signOut error:", e);
                    }
                }
                localStorage.removeItem('maintainiq_mock_current_user');
                localStorage.removeItem('maintainiq_active_role_override');
                window.location.href = 'login.html';
            }
        });
    }

    // Role Switcher (Safe checking if DOM element exists)
    if (DOM.roleSelect) {
        DOM.roleSelect.addEventListener('change', (e) => {
            AppState.currentRole = e.target.value;
            document.body.setAttribute('data-role', AppState.currentRole);
            
            // Dynamically modulate UI layouts based on targeted role updates
            applyRoleBasedUI(AppState.currentRole);
            
            // Adjust views accessibility
            if (AppState.currentRole === 'public') {
                AppState.activeAssetId = "asset_1";
                switchView('public-asset');
            } else {
                if (AppState.currentView === 'public-asset') {
                    switchView('dashboard');
                } else if (AppState.currentRole === 'technician' && AppState.currentView === 'config') {
                    switchView('dashboard'); // Kick technician out of configuration panel securely
                } else {
                    renderCurrentView();
                }
            }
        });
    }

    // Theme Switcher Toggle
    DOM.themeToggle.addEventListener('click', () => {
        const targetTheme = AppState.theme === 'light' ? 'dark' : 'light';
        setTheme(targetTheme);
    });

    // Search and Filter Listeners
    document.getElementById('asset-search').addEventListener('input', filterAssets);
    document.getElementById('asset-filter-status').addEventListener('change', filterAssets);
    document.getElementById('asset-filter-category').addEventListener('change', filterAssets);

    document.getElementById('issue-search').addEventListener('input', filterIssues);
    document.getElementById('issue-filter-priority').addEventListener('change', filterIssues);
    document.getElementById('issue-filter-status').addEventListener('change', filterIssues);

    // Modal close hooks
    document.querySelectorAll('.modal-close, .btn-modal-close').forEach(btn => {
        btn.addEventListener('click', (e) => {
            const modal = e.target.closest('.modal-overlay');
            if (modal) modal.classList.remove('active');
        });
    });

    // Asset registration open trigger
    const btnAddAsset = document.getElementById('btn-add-asset');
    if (btnAddAsset) {
        btnAddAsset.addEventListener('click', () => {
            DOM.formAsset.reset();
            document.getElementById('asset-id-field').value = '';
            document.getElementById('asset-modal-title').innerText = 'Register New Asset';
            DOM.modalAsset.classList.add('active');
        });
    }

    // Submit Asset Form
    DOM.formAsset.addEventListener('submit', handleAssetSubmit);

    // Submit Issue Form
    DOM.formIssue.addEventListener('submit', handleIssueSubmit);

    // Submit Maintenance log Form
    DOM.formMaintenance.addEventListener('submit', handleMaintenanceSubmit);

    // Submit Config Form
    DOM.formConfig.addEventListener('submit', handleConfigSubmit);

    // NLP Auto Triage Trigger
    document.getElementById('btn-ai-triage').addEventListener('click', triggerAITriage);

    // Reset DB button trigger
    document.getElementById('btn-reset-db').addEventListener('click', () => {
        if (confirm("Reset application database to initial mockup assets? All custom items will be cleared.")) {
            DBAdapter.resetDatabase();
            DBAdapter.init();
            renderCurrentView();
            alert("Database has been reset successfully.");
        }
    });

    // Detect user inputs in issue form fields to check if they edited AI suggested values
    ['issue-title', 'issue-category', 'issue-priority'].forEach(fieldId => {
        const element = document.getElementById(fieldId);
        element.addEventListener('input', () => {
            if (AppState.lastAiSuggestion) {
                const key = fieldId.replace('issue-', '');
                if (element.value !== AppState.lastAiSuggestion[key]) {
                    AppState.aiFieldsModified[key] = true;
                }
            }
        });
    });
}

// Global UI Modifier helper based on Roles
function applyRoleBasedUI(role) {
    const adminElements = document.querySelectorAll('.admin-only');
    const techElements = document.querySelectorAll('.tech-only');
    
    if (role === 'admin') {
        adminElements.forEach(el => el.style.display = '');
        techElements.forEach(el => el.style.display = 'none');
        if (DOM.userDisplayName) DOM.userDisplayName.innerText = "Admin";
        if (DOM.userAvatar) DOM.userAvatar.innerText = "A";
    } else if (role === 'technician') {
        adminElements.forEach(el => el.style.display = 'none');
        techElements.forEach(el => el.style.display = '');
        if (DOM.userDisplayName) DOM.userDisplayName.innerText = "John (Tech)";
        if (DOM.userAvatar) DOM.userAvatar.innerText = "J";
    } else {
        // Public mode structures
        adminElements.forEach(el => el.style.display = 'none');
        techElements.forEach(el => el.style.display = 'none');
        if (DOM.userDisplayName) DOM.userDisplayName.innerText = "Public Portal";
        if (DOM.userAvatar) DOM.userAvatar.innerText = "P";
    }
}

// Global Theme setter
function setTheme(theme) {
    AppState.theme = theme;
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('maintainiq_theme', theme);
    
    // Update theme toggle icon
    if (theme === 'dark') {
        DOM.themeToggle.innerHTML = `
            <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <circle cx="12" cy="12" r="4"></circle>
                <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"></path>
            </svg>
        `;
    } else {
        DOM.themeToggle.innerHTML = `
            <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"></path>
            </svg>
        `;
    }
}

// Router switcher helper
function switchView(viewName) {
    // Role-based route protection: non-admins cannot access System Configuration
    if (viewName === 'config' && AppState.currentRole !== 'admin') {
        viewName = 'dashboard';
    }

    AppState.currentView = viewName;
    
    // Show active sidebar button
    document.querySelectorAll('.nav-item').forEach(item => item.classList.remove('active'));
    
    // Hide all view wrappers
    DOM.viewDashboard.style.display = 'none';
    DOM.viewAssets.style.display = 'none';
    DOM.viewIssues.style.display = 'none';
    if (DOM.viewConfig) DOM.viewConfig.style.display = 'none';
    DOM.viewPublicAsset.style.display = 'none';
    if (DOM.viewMyTasks) DOM.viewMyTasks.style.display = 'none';

    // Update Header Display
    if (viewName === 'public-asset') {
        DOM.viewPublicAsset.style.display = 'block';
        DOM.headerTitle.innerText = "Public Asset Portal";
    } else {
        if (viewName === 'dashboard') {
            DOM.viewDashboard.style.display = 'block';
            DOM.navDashboard.classList.add('active');
            DOM.headerTitle.innerText = "Command Dashboard";
        } else if (viewName === 'assets') {
            DOM.viewAssets.style.display = 'block';
            DOM.navAssets.classList.add('active');
            DOM.headerTitle.innerText = "Asset Inventory";
        } else if (viewName === 'issues') {
            DOM.viewIssues.style.display = 'block';
            DOM.navIssues.classList.add('active');
            DOM.headerTitle.innerText = "Maintenance Requests";
        } else if (viewName === 'config' && AppState.currentRole === 'admin') {
            if (DOM.viewConfig) DOM.viewConfig.style.display = 'block';
            if (DOM.navConfig) DOM.navConfig.classList.add('active');
            DOM.headerTitle.innerText = "System Configuration";
        } else if (viewName === 'my-tasks') {
            if (DOM.viewMyTasks) DOM.viewMyTasks.style.display = 'block';
            if (DOM.navMyTasks) DOM.navMyTasks.classList.add('active');
            DOM.headerTitle.innerText = "My Assigned Jobs";
        }
    }
    
    renderCurrentView();
}

// Render dynamic contents for current view
async function renderCurrentView() {
    // Sidebar visibility depending on public mode
    const sidebar = document.querySelector('.app-sidebar');
    if (AppState.currentView === 'public-asset') {
        sidebar.style.display = 'none';
    } else {
        sidebar.style.display = 'flex';
    }

    if (AppState.currentView === 'dashboard') {
        await renderDashboard();
    } else if (AppState.currentView === 'assets') {
        await renderAssetsList();
    } else if (AppState.currentView === 'issues') {
        await renderIssuesList();
    } else if (AppState.currentView === 'public-asset') {
        await renderPublicAssetPage();
    } else if (AppState.currentView === 'my-tasks') {
        await renderTechnicianTasks(); // NEW Dynamic rendering block invocation
    }
}

// ----------------------------------------------------
// VIEW RENDERING LOGIC
// ----------------------------------------------------

// NEW FEATURE: Tech-Specific Task Board rendering inside dashboard engine parameters
async function renderTechnicianTasks() {
    const issues = await DBAdapter.getIssues();
    const assets = await DBAdapter.getAssets();
    
    // Hardcoded target key reference match simulator for logged-in technician John
    const myJobs = issues.filter(i => i.assignedTechnicianId === 'tech_john');
    
    // Construct element directly inside view mapping container parameters
    const container = DOM.viewMyTasks;
    container.innerHTML = `
        <div class="section-card">
            <h3 class="section-title" style="margin-bottom: 1.5rem;">Assigned Maintenance Operations</h3>
            <div class="table-responsive">
                <table class="custom-table">
                    <thead>
                        <tr>
                            <th>Ticket #</th>
                            <th>Issue & Target Asset</th>
                            <th>Priority Flag</th>
                            <th>Current State</th>
                            <th>Workflow Action</th>
                        </tr>
                    </thead>
                    <tbody id="my-tasks-table-body"></tbody>
                </table>
            </div>
        </div>
    `;
    
    const body = document.getElementById('my-tasks-table-body');
    if (myJobs.length === 0) {
        body.innerHTML = `<tr><td colspan="5" style="text-align:center;color:var(--text-muted);padding:2rem;">No jobs currently assigned to your queue.</td></tr>`;
        return;
    }

    myJobs.forEach(issue => {
        const asset = assets.find(a => a.id === issue.assetId) || { name: 'Unknown Device', code: 'N/A' };
        const row = document.createElement('tr');
        row.innerHTML = `
            <td><strong>${issue.issueNumber}</strong></td>
            <td>
                <div style="font-weight:600;">${issue.title}</div>
                <div style="font-size:0.75rem;color:var(--text-secondary);">${asset.name} (${asset.code})</div>
            </td>
            <td><span class="badge badge-priority-${issue.priority.toLowerCase()}">${issue.priority}</span></td>
            <td><span class="badge badge-status-${issue.status.toLowerCase().replace(/ /g, '_')}">${issue.status}</span></td>
            <td>
                <button class="btn btn-primary btn-sm" onclick="openIssueWorkflow('${issue.id}')">Execute Work</button>
            </td>
        `;
        body.appendChild(row);
    });
}

async function renderDashboard() {
    const assets = await DBAdapter.getAssets();
    const issues = await DBAdapter.getIssues();
    
    // 1. Calculate Stats
    DOM.statTotalAssets.innerText = assets.length;
    DOM.statActiveIssues.innerText = issues.filter(i => ['Reported', 'Assigned', 'Inspection Started', 'Maintenance In Progress', 'Waiting for Parts', 'Reopened'].includes(i.status)).length;
    DOM.statUnderMaint.innerText = assets.filter(a => a.status === 'Under Maintenance' || a.status === 'Under Inspection').length;
    DOM.statOutOfService.innerText = assets.filter(a => a.status === 'Out of Service').length;

    // 2. Render Recent Issues List (Limit to 5)
    const issuesBody = document.getElementById('recent-issues-list');
    issuesBody.innerHTML = '';
    
    const activeIssues = issues.slice(0, 5);
    
    if (activeIssues.length === 0) {
        issuesBody.innerHTML = `<tr><td colspan="5" style="text-align:center;color:var(--text-muted);">No reported issues found.</td></tr>`;
    } else {
        for (let issue of activeIssues) {
            const asset = assets.find(a => a.id === issue.assetId) || { name: 'Unknown Asset', code: 'N/A' };
            const row = document.createElement('tr');
            row.innerHTML = `
                <td><strong>${issue.issueNumber}</strong></td>
                <td>
                    <div style="font-weight:600;">${issue.title}</div>
                    <div style="font-size:0.75rem;color:var(--text-secondary);">${asset.name} (${asset.code})</div>
                </td>
                <td><span class="badge badge-priority-${issue.priority.toLowerCase()}">${issue.priority}</span></td>
                <td><span class="badge badge-status-${issue.status.toLowerCase().replace(/ /g, '_')}">${issue.status}</span></td>
                <td>
                    <button class="btn btn-secondary btn-sm" onclick="openIssueWorkflow('${issue.id}')">Manage</button>
                </td>
            `;
            issuesBody.appendChild(row);
        }
    }

    // 3. Render Quick Assets Table
    const assetsBody = document.getElementById('recent-assets-list');
    assetsBody.innerHTML = '';
    
    const displayAssets = assets.slice(0, 5);
    for (let asset of displayAssets) {
        const row = document.createElement('tr');
        row.innerHTML = `
            <td><strong>${asset.code}</strong></td>
            <td>${asset.name}</td>
            <td>${asset.location}</td>
            <td><span class="badge badge-status-${asset.status.toLowerCase().replace(/ /g, '_')}">${asset.status}</span></td>
            <td>
                <button class="btn btn-secondary btn-sm" onclick="viewAssetDetails('${asset.id}')">View Details</button>
            </td>
        `;
        assetsBody.appendChild(row);
    }
}

async function renderAssetsList() {
    const assets = await DBAdapter.getAssets();
    
    // Fill category filters dynamically
    const categories = [...new Set(assets.map(a => a.category))];
    const catFilter = document.getElementById('asset-filter-category');
    catFilter.innerHTML = '<option value="">All Categories</option>';
    categories.forEach(cat => {
        catFilter.innerHTML += `<option value="${cat}">${cat}</option>`;
    });

    filterAssets();
}

async function filterAssets() {
    const assets = await DBAdapter.getAssets();
    const query = document.getElementById('asset-search').value.toLowerCase();
    const statusVal = document.getElementById('asset-filter-status').value;
    const categoryVal = document.getElementById('asset-filter-category').value;

    const filtered = assets.filter(a => {
        const matchesQuery = a.name.toLowerCase().includes(query) || a.code.toLowerCase().includes(query) || a.location.toLowerCase().includes(query);
        const matchesStatus = statusVal === '' || a.status === statusVal;
        const matchesCategory = categoryVal === '' || a.category === categoryVal;
        return matchesQuery && matchesStatus && matchesCategory;
    });

    const body = document.getElementById('assets-table-body');
    body.innerHTML = '';

    if (filtered.length === 0) {
        body.innerHTML = `<tr><td colspan="7" style="text-align:center;color:var(--text-muted);padding:2rem;">No matching assets found.</td></tr>`;
        return;
    }

    filtered.forEach(asset => {
        const row = document.createElement('tr');
        row.innerHTML = `
            <td><strong>${asset.code}</strong></td>
            <td>${asset.name}</td>
            <td>${asset.category}</td>
            <td>${asset.location}</td>
            <td><span class="badge badge-status-${asset.status.toLowerCase().replace(/ /g, '_')}">${asset.status}</span></td>
            <td>${asset.nextServiceDate || 'N/A'}</td>
            <td>
                <div style="display:flex;gap:0.5rem;">
                    <button class="btn btn-secondary btn-sm" onclick="viewAssetDetails('${asset.id}')">Inspect</button>
                    ${AppState.currentRole === 'admin' ? `<button class="btn btn-outline btn-sm" onclick="editAsset('${asset.id}')">Edit</button>` : ''}
                </div>
            </td>
        `;
        body.appendChild(row);
    });
}

async function renderIssuesList() {
    await DBAdapter.getIssues();
    await DBAdapter.getAssets();
    filterIssues();
}

async function filterIssues() {
    const issues = await DBAdapter.getIssues();
    const assets = await DBAdapter.getAssets();
    const query = document.getElementById('issue-search').value.toLowerCase();
    const priorityVal = document.getElementById('issue-filter-priority').value;
    const statusVal = document.getElementById('issue-filter-status').value;

    const filtered = issues.filter(i => {
        const asset = assets.find(a => a.id === i.assetId) || { name: '', code: '' };
        const matchesQuery = i.title.toLowerCase().includes(query) || i.issueNumber.toLowerCase().includes(query) || asset.name.toLowerCase().includes(query);
        const matchesPriority = priorityVal === '' || i.priority === priorityVal;
        const matchesStatus = statusVal === '' || i.status === statusVal;
        return matchesQuery && matchesPriority && matchesStatus;
    });

    const body = document.getElementById('issues-table-body');
    body.innerHTML = '';

    if (filtered.length === 0) {
        body.innerHTML = `<tr><td colspan="6" style="text-align:center;color:var(--text-muted);padding:2rem;">No matching maintenance requests found.</td></tr>`;
        return;
    }

    filtered.forEach(issue => {
        const asset = assets.find(a => a.id === issue.assetId) || { name: 'Unknown Asset', code: 'N/A' };
        const row = document.createElement('tr');
        
        let technicianInfo = 'Unassigned';
        if (issue.assignedTechnicianId) {
            const techs = { "tech_john": "John (HVAC)", "tech_sarah": "Sarah (AV)", "tech_mike": "Mike (Mech)" };
            technicianInfo = techs[issue.assignedTechnicianId] || issue.assignedTechnicianId;
        }

        let actionsHtml = `<button class="btn btn-secondary btn-sm" onclick="openIssueWorkflow('${issue.id}')">Manage</button>`;

        row.innerHTML = `
            <td><strong>${issue.issueNumber}</strong></td>
            <td>
                <div style="font-weight:600;">${issue.title}</div>
                <div style="font-size:0.75rem;color:var(--text-secondary);">${asset.name} (${asset.code})</div>
            </td>
            <td><span class="badge badge-priority-${issue.priority.toLowerCase()}">${issue.priority}</span></td>
            <td><span class="badge badge-status-${issue.status.toLowerCase().replace(/ /g, '_')}">${issue.status}</span></td>
            <td><strong>${technicianInfo}</strong></td>
            <td>
                <div style="display:flex;gap:0.5rem;">
                    ${actionsHtml}
                </div>
            </td>
        `;
        body.appendChild(row);
    });
}

async function renderPublicAssetPage() {
    if (!AppState.activeAssetId) {
        DOM.viewPublicAsset.innerHTML = `<div class="section-card" style="text-align:center;"><h3>No Asset Selected</h3><p>Please select an asset from the inventory or scan a QR code.</p></div>`;
        return;
    }

    const asset = await DBAdapter.getAssetById(AppState.activeAssetId);
    if (!asset) {
        DOM.viewPublicAsset.innerHTML = `
            <div class="section-card" style="text-align:center;">
                <h3 style="color:var(--danger)">Asset Not Found</h3>
                <p>The asset identifier is invalid or the record has been deleted.</p>
                <button class="btn btn-primary" onclick="switchView('dashboard')" style="margin-top:1rem;">Back to Dashboard</button>
            </div>
        `;
        return;
    }

    const container = document.getElementById('public-asset-container');
    const isRetired = asset.status === 'Retired';
    const history = await DBAdapter.getAssetHistory(asset.id);
    let historyHtml = '';
    
    if (history.length === 0) {
        historyHtml = '<p style="color:var(--text-muted);font-size:0.875rem;">No recent service actions logged.</p>';
    } else {
        const safeHistory = history.filter(h => !h.action.includes('Internal') && !h.details.includes('Internal'));
        safeHistory.slice(0, 3).forEach(h => {
            const date = new Date(h.createdAt).toLocaleDateString();
            historyHtml += `
                <div class="history-item">
                    <div class="history-circle"></div>
                    <div class="history-item-header">
                        <span class="history-actor">Service Action</span>
                        <span>${date}</span>
                    </div>
                    <div class="history-desc">${h.action}: ${h.details}</div>
                </div>
            `;
        });
    }

    container.innerHTML = `
        <div class="asset-details-grid">
            <div>
                <div class="section-card" style="margin-bottom:1.5rem; position:relative;">
                    ${isRetired ? `<div style="position:absolute;top:10px;right:10px;" class="badge badge-status-retired">RETIRED</div>` : ''}
                    <h3 style="font-size:1.5rem;margin-bottom:0.25rem;">${asset.name}</h3>
                    <div style="font-family:monospace;color:var(--text-muted);margin-bottom:1.5rem;">Asset ID: ${asset.code}</div>
                    
                    <div style="display:grid;grid-template-columns:1fr 1fr;gap:1.5rem;">
                        <div class="details-block">
                            <div class="details-title">Location</div>
                            <div class="details-value">${asset.location}</div>
                        </div>
                        <div class="details-block">
                            <div class="details-title">Category</div>
                            <div class="details-value">${asset.category}</div>
                        </div>
                        <div class="details-block">
                            <div class="details-title">Current Status</div>
                            <div class="details-value">
                                <span class="badge badge-status-${asset.status.toLowerCase().replace(/ /g, '_')}">${asset.status}</span>
                            </div>
                        </div>
                        <div class="details-block">
                            <div class="details-title">Condition</div>
                            <div class="details-value">${asset.condition}</div>
                        </div>
                    </div>
                    
                    <hr style="border:0;border-top:1px solid var(--border-color);margin:1.5rem 0;" />
                    
                    <div style="display:grid;grid-template-columns:1fr 1fr;gap:1.5rem;">
                        <div class="details-block">
                            <div class="details-title">Last Service</div>
                            <div class="details-value">${asset.lastServiceDate || 'N/A'}</div>
                        </div>
                        <div class="details-block">
                            <div class="details-title">Next Scheduled Service</div>
                            <div class="details-value">${asset.nextServiceDate || 'N/A'}</div>
                        </div>
                    </div>
                </div>

                <div class="section-card">
                    <h4 style="margin-bottom:1rem;">Asset Service Timeline</h4>
                    <div class="history-timeline">
                        ${historyHtml}
                    </div>
                </div>
            </div>

            <div>
                <div class="section-card" style="text-align:center; background-color: var(--bg-accent); border-color: var(--primary);">
                    <h4 style="margin-bottom:1rem; color: var(--primary);">Report a Device Issue</h4>
                    <p style="font-size:0.875rem;margin-bottom:1.5rem;color:var(--text-secondary);">
                        Experiencing problems with this device? Tap below to invoke our automated AI-assisted issue triage.
                    </p>
                    <button class="btn btn-primary" onclick="openReportIssueModal()" ${isRetired ? 'disabled' : ''} style="width:100%;">
                        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="margin-right:0.25rem;">
                            <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"></path>
                            <line x1="12" y1="9" x2="12" y2="13"></line>
                            <line x1="12" y1="17" x2="12.01" y2="17"></line>
                        </svg>
                        Report Asset Issue
                    </button>
                    ${isRetired ? `<p style="font-size:0.75rem;color:var(--danger);margin-top:0.5rem;font-weight:600;">Retired assets cannot accept new tickets.</p>` : ''}
                </div>
            </div>
        </div>
    `;
}

// ----------------------------------------------------
// ACTION & WORKFLOW HANDLERS
// ----------------------------------------------------

async function handleAssetSubmit(e) {
    e.preventDefault();
    const id = document.getElementById('asset-id-field').value;
    const code = document.getElementById('asset-code').value.trim();
    const name = document.getElementById('asset-name').value.trim();
    const category = document.getElementById('asset-category').value;
    const location = document.getElementById('asset-location').value.trim();
    const condition = document.getElementById('asset-condition').value;
    const status = document.getElementById('asset-status').value;
    const lastServiceDate = document.getElementById('asset-last-service').value;
    const nextServiceDate = document.getElementById('asset-next-service').value;

    const assetData = { code, name, category, location, condition, status, lastServiceDate, nextServiceDate };
    if (id) assetData.id = id;

    try {
        const saved = await DBAdapter.saveAsset(assetData);
        const actionText = id ? "Asset Updated" : "Asset Registered";
        const detailsText = id ? `Updated details for ${name}` : `Created initial record for ${name}`;
        await DBAdapter.addHistory(saved.id, actionText, "Admin User", detailsText);
        
        DOM.modalAsset.classList.remove('active');
        renderCurrentView();
        alert(id ? "Asset updated successfully!" : "Asset registered successfully!");
    } catch (err) {
        alert(err.message);
    }
}

async function editAsset(id) {
    const asset = await DBAdapter.getAssetById(id);
    if (!asset) return;

    document.getElementById('asset-id-field').value = asset.id;
    document.getElementById('asset-code').value = asset.code;
    document.getElementById('asset-name').value = asset.name;
    document.getElementById('asset-category').value = asset.category;
    document.getElementById('asset-location').value = asset.location;
    document.getElementById('asset-condition').value = asset.condition;
    document.getElementById('asset-status').value = asset.status;
    document.getElementById('asset-last-service').value = asset.lastServiceDate || '';
    document.getElementById('asset-next-service').value = asset.nextServiceDate || '';

    document.getElementById('asset-modal-title').innerText = 'Modify Asset Details';
    DOM.modalAsset.classList.add('active');
}

async function viewAssetDetails(id) {
    const asset = await DBAdapter.getAssetById(id);
    if (!asset) return;

    AppState.activeAssetId = asset.id;
    
    document.getElementById('detail-asset-name').innerText = asset.name;
    document.getElementById('detail-asset-code').innerText = asset.code;
    document.getElementById('detail-asset-location').innerText = asset.location;
    document.getElementById('detail-asset-category').innerText = asset.category;
    document.getElementById('detail-asset-status').innerText = asset.status;
    document.getElementById('detail-asset-condition').innerText = asset.condition;
    document.getElementById('detail-asset-last').innerText = asset.lastServiceDate || 'N/A';
    document.getElementById('detail-asset-next').innerText = asset.nextServiceDate || 'N/A';

    const badge = document.getElementById('detail-asset-status-badge');
    badge.className = `badge badge-status-${asset.status.toLowerCase().replace(/ /g, '_')}`;
    badge.innerText = asset.status;

    const history = await DBAdapter.getAssetHistory(asset.id);
    const body = document.getElementById('detail-history-timeline');
    body.innerHTML = '';

    if (history.length === 0) {
        body.innerHTML = '<p style="color:var(--text-muted);font-size:0.875rem;">No history logged for this asset.</p>';
    } else {
        history.forEach(h => {
            const date = new Date(h.createdAt).toLocaleString();
            body.innerHTML += `
                <div class="history-item">
                    <div class="history-circle"></div>
                    <div class="history-item-header">
                        <span class="history-actor">${h.actor}</span>
                        <span>${date}</span>
                    </div>
                    <div class="history-desc"><strong>${h.action}</strong>: ${h.details}</div>
                </div>
            `;
        });
    }

    const qrContainer = document.getElementById('detail-qr-canvas');
    qrContainer.innerHTML = '';
    const publicUrl = `${window.location.origin}${window.location.pathname}?assetId=${asset.id}`;
    document.getElementById('detail-public-url-text').value = publicUrl;
    
    if (window.QRCode) {
        new QRCode(qrContainer, {
            text: publicUrl,
            width: 140,
            height: 140,
            colorDark: "#000000",
            colorLight: "#ffffff",
            correctLevel: QRCode.CorrectLevel.H
        });
    } else {
        qrContainer.innerHTML = `<div style="padding:2rem 0;color:var(--text-muted);font-size:0.75rem;">QR Code engine loading...</div>`;
    }

    document.getElementById('print-org-name').innerText = "SMIT Maintenance IQ";
    document.getElementById('print-asset-name').innerText = asset.name;
    document.getElementById('print-asset-code').innerText = asset.code;
    document.getElementById('print-asset-loc').innerText = asset.location;

    DOM.modalAssetDetails.classList.add('active');
}

window.printAssetLabel = function() {
    const printContents = document.getElementById('printable-qr-label').outerHTML;
    const printWindow = window.open('', '_blank');
    printWindow.document.write(`
        <html>
        <head>
            <title>Print Asset Label - ${AppState.activeAssetId}</title>
            <style>
                body { font-family: monospace; display:flex; justify-content:center; align-items:center; height:100vh; margin:0; }
                .qr-label-container { border: 2px dashed #000000; padding: 2rem; width: 300px; text-align: center; }
                .qr-label-header { font-size: 1.2rem; font-weight: bold; border-bottom: 1.5px solid #000000; padding-bottom: 0.5rem; margin-bottom: 1rem; }
                .qr-code-canvas { margin: 1rem auto; display:flex; justify-content:center; }
                .qr-code-canvas canvas { width: 150px; height: 150px; }
                .qr-label-footer { margin-top: 1rem; font-size: 0.8rem; border-top: 1px solid #000000; padding-top: 0.5rem; }
            </style>
        </head>
        <body>
            ${printContents}
            <script>
                window.onload = function() {
                    const canvasSource = window.opener.document.querySelector("#detail-qr-canvas canvas");
                    if (canvasSource) {
                        const destCanvas = document.querySelector(".qr-code-canvas canvas");
                        if (destCanvas) {
                            const ctx = destCanvas.getContext('2d');
                            destCanvas.width = canvasSource.width;
                            destCanvas.height = canvasSource.height;
                            ctx.drawImage(canvasSource, 0, 0);
                        }
                    }
                    window.print();
                    window.close();
                };
            </script>
        </body>
        </html>
    `);
    printWindow.document.close();
};

window.copyPublicAssetLink = function() {
    const copyText = document.getElementById('detail-public-url-text');
    copyText.select();
    copyText.setSelectionRange(0, 99999);
    navigator.clipboard.writeText(copyText.value);
    alert("Public Asset link copied to clipboard:\n" + copyText.value);
};

window.openPublicAssetPageDirect = function() {
    DOM.modalAssetDetails.classList.remove('active');
    switchView('public-asset');
};

// ----------------------------------------------------
// ISSUE SUBMISSION & TRIAGE
// ----------------------------------------------------

window.openReportIssueModal = function() {
    DOM.formIssue.reset();
    document.getElementById('issue-asset-id').value = AppState.activeAssetId;
    document.getElementById('ai-suggestions-container').style.display = 'none';
    DOM.modalIssue.classList.add('active');
};

async function triggerAITriage() {
    const complaint = document.getElementById('issue-complaint').value.trim();
    if (!complaint) {
        alert("Please enter details of the problem before analyzing.");
        return;
    }

    const assetId = document.getElementById('issue-asset-id').value;
    const asset = await DBAdapter.getAssetById(assetId);
    
    const history = await DBAdapter.getAssetHistory(assetId);
    asset.historyCount = history.filter(h => h.action.includes("Issue") || h.action.includes("Maintenance")).length;

    const btn = document.getElementById('btn-ai-triage');
    const originalText = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = `<span class="spinner" style="margin-right:0.25rem;"></span> Analyzing...`;

    const apiKey = localStorage.getItem('maintainiq_gemini_key') || '';

    try {
        const triage = await AITriageService.analyzeIssue(complaint, asset, apiKey);
        
        AppState.lastAiSuggestion = triage;
        AppState.aiFieldsModified = { title: false, category: false, priority: false };

        document.getElementById('issue-title').value = triage.title;
        document.getElementById('issue-category').value = triage.category;
        
        const prioritySelect = document.getElementById('issue-priority');
        for (let opt of prioritySelect.options) {
            if (opt.value.toLowerCase() === triage.priority.toLowerCase()) {
                prioritySelect.value = opt.value;
                break;
            }
        }

        document.getElementById('ai-sugg-causes').innerHTML = triage.possibleCauses.map(c => `<li>${c}</li>`).join('');
        document.getElementById('ai-sugg-checks').innerHTML = triage.initialChecks.map(c => `<li>${c}</li>`).join('');
        
        const patternWarning = document.getElementById('ai-sugg-warning-item');
        if (triage.recurringPatternWarning) {
            patternWarning.style.display = 'block';
            document.getElementById('ai-sugg-warning').innerText = triage.recurringPatternWarning;
        } else {
            patternWarning.style.display = 'none';
        }

        document.getElementById('ai-suggestions-container').style.display = 'block';
    } catch (err) {
        alert("Error invoking AI Triage: " + err.message);
    } finally {
        btn.disabled = false;
        btn.innerHTML = originalText;
    }
}

async function handleIssueSubmit(e) {
    e.preventDefault();
    const assetId = document.getElementById('issue-asset-id').value;
    const title = document.getElementById('issue-title').value.trim();
    const description = document.getElementById('issue-complaint').value.trim();
    const category = document.getElementById('issue-category').value;
    const priority = document.getElementById('issue-priority').value;
    const reporterName = document.getElementById('issue-reporter-name').value.trim();
    const reporterEmail = document.getElementById('issue-reporter-email').value.trim();

    if (!title || !description || !reporterName) {
        alert("Please review AI outputs and fill in reporter identity fields.");
        return;
    }

    let wasAiAssisted = AppState.lastAiSuggestion !== null;
    let wasEdited = false;
    if (wasAiAssisted) {
        wasEdited = AppState.aiFieldsModified.title || AppState.aiFieldsModified.category || AppState.aiFieldsModified.priority;
    }

    const issueData = {
        assetId, title, description, category, priority,
        status: "Reported", reporterName, reporterEmail,
        aiGenerated: wasAiAssisted, aiEdited: wasEdited, assignedTechnicianId: ""
    };

    try {
        const saved = await DBAdapter.saveIssue(issueData);
        const auditDetails = `New ticket ${saved.issueNumber} submitted: "${title}". AI Assisted: ${wasAiAssisted ? 'Yes' : 'No'}, User Edited suggestions: ${wasEdited ? 'Yes' : 'No'}`;
        await DBAdapter.addHistory(assetId, "Issue Reported", reporterName, auditDetails);
        
        DOM.modalIssue.classList.remove('active');
        AppState.lastAiSuggestion = null;
        
        if (AppState.currentView === 'public-asset') {
            renderPublicAssetPage();
        } else {
            renderCurrentView();
        }
        
        alert(`Maintenance ticket successfully logged! Ticket Number: ${saved.issueNumber}`);
    } catch (err) {
        alert("Error saving issue: " + err.message);
    }
}

// ----------------------------------------------------
// TECHNICIAN & WORKFLOW DETAILS DIALOG
// ----------------------------------------------------

window.openIssueWorkflow = async function(id) {
    const issue = await DBAdapter.getIssueById(id);
    if (!issue) return;

    AppState.activeIssueId = issue.id;
    const asset = await DBAdapter.getAssetById(issue.assetId);

    document.getElementById('workflow-issue-num').innerText = issue.issueNumber;
    document.getElementById('workflow-issue-title').innerText = issue.title;
    document.getElementById('workflow-issue-priority').innerText = issue.priority;
    document.getElementById('workflow-issue-priority').className = `badge badge-priority-${issue.priority.toLowerCase()}`;
    document.getElementById('workflow-issue-status').innerText = issue.status;
    document.getElementById('workflow-issue-status').className = `badge badge-status-${issue.status.toLowerCase().replace(/ /g, '_')}`;
    
    document.getElementById('workflow-asset-details').innerText = `${asset.name} [${asset.code}] located in ${asset.location}`;
    document.getElementById('workflow-issue-desc').innerText = issue.description;
    document.getElementById('workflow-issue-reporter').innerText = `${issue.reporterName} (${issue.reporterEmail})`;
    
    document.getElementById('workflow-ai-status').innerHTML = issue.aiGenerated 
        ? `<span class="badge" style="background-color:var(--info-light);color:var(--info);">AI Assisted ${issue.aiEdited ? '(Edited by user)' : ''}</span>`
        : `<span class="badge" style="background-color:var(--bg-tertiary);color:var(--text-muted);">None</span>`;

    const assignSec = document.getElementById('workflow-assignment-section');
    const techSelect = document.getElementById('workflow-assign-tech');
    techSelect.value = issue.assignedTechnicianId || '';

    const actionsPanel = document.getElementById('workflow-actions-panel');
    actionsPanel.innerHTML = '';

    const isClosed = issue.status === 'Closed';
    const isResolved = issue.status === 'Resolved';

    if (AppState.currentRole === 'admin') {
        if (assignSec) assignSec.style.display = 'block';
        
        if (isResolved) {
            actionsPanel.innerHTML += `<button class="btn btn-primary" onclick="updateIssueStatusDirect('Closed')">Approve Resolution & Close Ticket</button>`;
            actionsPanel.innerHTML += `<button class="btn btn-outline" onclick="updateIssueStatusDirect('Reopened')">Reopen Ticket</button>`;
        } else if (isClosed) {
            actionsPanel.innerHTML += `<button class="btn btn-outline" onclick="updateIssueStatusDirect('Reopened')">Reopen Closed Ticket</button>`;
        } else {
            actionsPanel.innerHTML += `<button class="btn btn-primary btn-sm" onclick="saveAssignmentAction()">Update Ticket Assignment</button>`;
        }
    } else if (AppState.currentRole === 'technician') {
        if (assignSec) assignSec.style.display = 'none';

        const isAssignedToMe = issue.assignedTechnicianId === 'tech_john';
        
        if (!issue.assignedTechnicianId) {
            actionsPanel.innerHTML = `<p style="color:var(--warning);font-size:0.875rem;font-weight:600;">Please contact Administrator to assign this ticket.</p>`;
        } else if (!isAssignedToMe) {
            actionsPanel.innerHTML = `<p style="color:var(--danger);font-size:0.875rem;font-weight:600;">This ticket is assigned to another technician.</p>`;
        } else {
            if (issue.status === 'Assigned' || issue.status === 'Reported' || issue.status === 'Reopened') {
                actionsPanel.innerHTML += `<button class="btn btn-primary" onclick="updateIssueStatusDirect('Inspection Started')">Begin Inspection</button>`;
            } else if (issue.status === 'Inspection Started') {
                actionsPanel.innerHTML += `<button class="btn btn-primary" onclick="updateIssueStatusDirect('Maintenance In Progress')">Begin Repair Work</button>`;
            } else if (issue.status === 'Maintenance In Progress' || issue.status === 'Waiting for Parts') {
                actionsPanel.innerHTML += `<button class="btn btn-success" onclick="openMaintenanceFormModal()">Record Maintenance & Resolve</button>`;
                actionsPanel.innerHTML += `<button class="btn btn-outline" onclick="updateIssueStatusDirect('Waiting for Parts')">Put on Hold (Waiting for Parts)</button>`;
            } else if (isResolved) {
                actionsPanel.innerHTML = `<p style="color:var(--success);font-size:0.875rem;font-weight:600;">Resolution pending Administrator approval.</p>`;
            } else if (isClosed) {
                actionsPanel.innerHTML = `<p style="color:var(--text-muted);font-size:0.875rem;">This ticket is closed and archived.</p>`;
            }
        }
    }

    DOM.modalMaintenance.classList.add('active');
};

window.saveAssignmentAction = async function() {
    const techId = document.getElementById('workflow-assign-tech').value;
    if (!AppState.activeIssueId) return;

    const issue = await DBAdapter.getIssueById(AppState.activeIssueId);
    const techName = techId ? document.getElementById('workflow-assign-tech').options[document.getElementById('workflow-assign-tech').selectedIndex].text : "Unassigned";

    try {
        const nextStatus = techId ? "Assigned" : "Reported";
        await DBAdapter.updateIssue(AppState.activeIssueId, {
            assignedTechnicianId: techId,
            status: nextStatus
        });
        
        await DBAdapter.addHistory(issue.assetId, "Issue Assigned", "Admin User", `Ticket assigned to ${techName}. Status updated to ${nextStatus}.`);
        
        DOM.modalMaintenance.classList.remove('active');
        renderCurrentView();
        alert(`Ticket successfully assigned to ${techName}.`);
    } catch(err) {
        alert(err.message);
    }
};

window.updateIssueStatusDirect = async function(status) {
    const issue = await DBAdapter.getIssueById(AppState.activeIssueId);
    if (!issue) return;

    let assetStatus = "Issue Reported";
    if (status === 'Inspection Started') {
        assetStatus = "Under Inspection";
    } else if (status === 'Maintenance In Progress') {
        assetStatus = "Under Maintenance";
    } else if (status === 'Reopened') {
        assetStatus = "Issue Reported";
    } else if (status === 'Closed') {
        assetStatus = "Operational";
    }

    try {
        await DBAdapter.updateIssue(issue.id, { status: status });
        
        const asset = await DBAdapter.getAssetById(issue.assetId);
        asset.status = assetStatus;
        await DBAdapter.saveAsset(asset);

        const actorName = AppState.currentRole === 'admin' ? "Admin User" : "Technician John";
        await DBAdapter.addHistory(issue.assetId, `Status Updated`, actorName, `Ticket status transitioned to "${status}". Asset set to "${assetStatus}".`);

        DOM.modalMaintenance.classList.remove('active');
        renderCurrentView();
        alert(`Status updated to: ${status}`);
    } catch(err) {
        alert(err.message);
    }
};

window.openMaintenanceFormModal = function() {
    DOM.formMaintenance.reset();
    document.getElementById('maint-issue-id').value = AppState.activeIssueId;
    
    const dateInput = document.getElementById('maint-date');
    const today = new Date().toISOString().split('T')[0];
    dateInput.value = today;

    DOM.modalAssetDetails.classList.remove('active');
    DOM.modalMaintenance.classList.remove('active');
    DOM.modalAsset.classList.remove('active');
    
    document.getElementById('modal-maint-form').classList.add('active');
};

async function handleMaintenanceSubmit(e) {
    e.preventDefault();
    const issueId = document.getElementById('maint-issue-id').value;
    const inspectionNotes = document.getElementById('maint-notes').value.trim();
    const workPerformed = document.getElementById('maint-work').value.trim();
    const partsReplaced = document.getElementById('maint-parts').value.trim();
    const cost = Number(document.getElementById('maint-cost').value);
    const serviceDate = document.getElementById('maint-date').value;
    const nextServiceDate = document.getElementById('maint-next-service').value;

    if (!workPerformed || !inspectionNotes) {
        alert("Please fill in inspection details and work description.");
        return;
    }

    if (cost < 0) {
        alert("Maintenance cost cannot be negative.");
        return;
    }

    if (nextServiceDate && serviceDate && new Date(nextServiceDate) < new Date(serviceDate)) {
        alert("Next service date cannot be before the maintenance completion date.");
        return;
    }

    try {
        const issue = await DBAdapter.getIssueById(issueId);
        
        const record = { issueId, inspectionNotes, workPerformed, partsReplaced, cost, completedAt: new Date(serviceDate).toISOString() };
        await DBAdapter.saveMaintenanceRecord(record);

        await DBAdapter.updateIssue(issueId, { status: "Resolved" });

        const asset = await DBAdapter.getAssetById(issue.assetId);
        asset.status = "Operational";
        asset.lastServiceDate = serviceDate;
        if (nextServiceDate) {
            asset.nextServiceDate = nextServiceDate;
        }
        await DBAdapter.saveAsset(asset);

        const actorName = "Technician John";
        const logDetail = `Completed maintenance: "${workPerformed}". Cost: $${cost.toFixed(2)}. Next service scheduled for: ${nextServiceDate || 'N/A'}`;
        await DBAdapter.addHistory(issue.assetId, "Maintenance Logged", actorName, logDetail);

        document.getElementById('modal-maint-form').classList.remove('active');
        renderCurrentView();
        alert("Maintenance logged and ticket resolved successfully!");
    } catch(err) {
        alert(err.message);
    }
}

// ----------------------------------------------------
// DATABASE & API CONFIGURATION PANELS
// ----------------------------------------------------

function loadFirebaseConfigInputs() {
    const configStr = localStorage.getItem('maintainiq_firebase_config');
    if (configStr) {
        try {
            const config = JSON.parse(configStr);
            document.getElementById('config-api-key').value = config.apiKey || '';
            document.getElementById('config-auth-domain').value = config.authDomain || '';
            document.getElementById('config-project-id').value = config.projectId || '';
            document.getElementById('config-storage-bucket').value = config.storageBucket || '';
            document.getElementById('config-messaging-sender').value = config.messagingSenderId || '';
            document.getElementById('config-app-id').value = config.appId || '';
        } catch(e) {}
    }
    
    document.getElementById('config-gemini-key').value = localStorage.getItem('maintainiq_gemini_key') || '';
}

async function handleConfigSubmit(e) {
    e.preventDefault();
    const apiKey = document.getElementById('config-api-key').value.trim();
    const authDomain = document.getElementById('config-auth-domain').value.trim();
    const projectId = document.getElementById('config-project-id').value.trim();
    const storageBucket = document.getElementById('config-storage-bucket').value.trim();
    const messagingSenderId = document.getElementById('config-messaging-sender').value.trim();
    const appId = document.getElementById('config-app-id').value.trim();

    const geminiKey = document.getElementById('config-gemini-key').value.trim();
    localStorage.setItem('maintainiq_gemini_key', geminiKey);

    if (apiKey && projectId) {
        const config = { apiKey, authDomain, projectId, storageBucket, messagingSenderId, appId };
        localStorage.setItem('maintainiq_firebase_config', JSON.stringify(config));
        
        const initialized = DBAdapter.init();
        if (initialized) {
            alert("Firebase configured and database re-connected successfully!");
        } else {
            alert("Firebase keys saved, but failed to connect (check if Firebase SDK is active). Falling back to mock.");
        }
    } else {
        localStorage.removeItem('maintainiq_firebase_config');
        DBAdapter.init();
        alert("Firebase keys cleared. Reverted to Local Storage Mock Mode.");
    }
    
    renderCurrentView();
}